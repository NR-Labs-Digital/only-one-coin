import { academicPeriods, classGroups, courses, platformSettings } from "@ooc/db";
import {
  ALMOST_FULL_STATUSES,
  almostFullEmails,
  type AlmostFullRecipient,
  type EmailScheduleSlot,
  type PermissionKey,
} from "@ooc/domain";
import { and, eq, isNull, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { insertOutboxEmails } from "@/infra/persistence/notification/DrizzleOutboxRepository.js";
import { outerEntrySlots } from "./classGroupModuleSql.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The permission whose holders are told (OOC-216). */
export const ALMOST_FULL_PERMISSION: PermissionKey = "catalog.almost_full_alerts";

/**
 * A class group is almost full (OOC-216): still selling, not retired (nor its
 * course or period), not a demo, and the seats it holds — within capacity and above it
 * (OOC-155) — reach `platform_settings.class_group_almost_full_percent` of its
 * capacity. Integers only: 100 × seats ≥ percent × capacity. The single SQL
 * definition, read by the alert, the class group list (badge and filter) and
 * the menu's count — `isAlmostFull` in the domain is the same rule.
 */
export function almostFullClassGroup(): SQL {
  const statuses = sql.join(
    ALMOST_FULL_STATUSES.map((status) => sql`${status}`),
    sql`, `,
  );
  return sql`(${classGroups.status} in (${statuses})
    and ${classGroups.deletedAt} is null
    and not ${classGroups.isDemo}
    and exists (select 1 from ${courses} where ${courses.id} = ${classGroups.courseId} and ${courses.deletedAt} is null)
    and exists (select 1 from ${academicPeriods} where ${academicPeriods.id} = ${classGroups.academicPeriodId} and ${academicPeriods.deletedAt} is null)
    and 100 * (${classGroups.seatsTaken} + ${classGroups.seatsOver})
      >= ${almostFullPercent()} * ${classGroups.capacity})`;
}

/**
 * The configured percent, read at the moment. The settings row is seeded by
 * `0014`; the fallback is the column's default, so a missing row never turns
 * the alert off in silence.
 */
export function almostFullPercent(): SQL {
  return sql`coalesce((select ${platformSettings.classGroupAlmostFullPercent} from ${platformSettings} limit 1), 80)`;
}

/**
 * The staff accounts told about an almost-full class group: live (not
 * retired, not blocked), whose cargo holds `catalog.almost_full_alerts` — the
 * board cargo through its `staff_profiles` row, a cargo created in Equipo
 * through `profile_id`, and `master`, who holds everything by code. A retired
 * cargo holds nothing (its row has `deleted_at`). The same answer the
 * `StaffAccessRegistry` gives a request, read from the database because this
 * runs inside the seat's transaction.
 */
async function recipientsOf(tx: Tx): Promise<AlmostFullRecipient[]> {
  const rows = await tx.execute<{ id: string; email: string; name: string }>(sql`
    select u."id", u."email", u."name"
      from "user" u
     where u."deletedAt" is null
       and coalesce(u."banned", false) = false
       and u."role" not in ('student', 'guardian', 'teacher')
       and (
         u."role" = 'master'
         or exists (
           select 1
             from "staff_profiles" p
             join "staff_profile_permissions" pp on pp."profile_id" = p."id"
            where p."deleted_at" is null
              and pp."permission" = ${ALMOST_FULL_PERMISSION}
              and (
                (u."role" = 'custom' and p."id" = u."profile_id")
                or (u."role" <> 'custom' and p."role_key" = u."role")
              )
         )
       )
     order by u."email"
  `);
  return rows.rows.map((row) => ({ userId: row.id, email: row.email, name: row.name }));
}

/**
 * Tells the team a class group is almost full (OOC-216), once. Called right
 * after a seat was taken, inside that seat's transaction — the checkout's
 * hold, the expired hold that came back paid, the manual enrollment, the move
 * and the return from a freeze all take their seat through one of the helpers
 * that call it — and after an edit of the class group, so a capacity cut that
 * lands it above the threshold is told too.
 *
 * The mark and the check are one conditional UPDATE on the row the seat's
 * UPDATE already locked: two seats crossing the threshold together write one
 * mark, and the e-mails go to the outbox with the seat — a rolled-back
 * enrollment leaves no e-mail behind. Nothing here can refuse the seat.
 */
export class ClassGroupAlmostFullAlert {
  /** `backofficeUrl` is the panel's origin (`BACKOFFICE_PUBLIC_URL`). */
  constructor(private readonly backofficeUrl: string) {}

  async afterSeatTaken(tx: Tx, classGroupId: string): Promise<void> {
    const [marked] = await tx
      .update(classGroups)
      .set({ almostFullNotifiedAt: sql`clock_timestamp()` })
      .where(and(eq(classGroups.id, classGroupId), isNull(classGroups.almostFullNotifiedAt), almostFullClassGroup()))
      .returning({ notifiedAt: classGroups.almostFullNotifiedAt });
    if (!marked?.notifiedAt) return;

    const [facts] = await tx
      .select({
        code: classGroups.code,
        courseName: courses.name,
        periodName: academicPeriods.name,
        slots: outerEntrySlots(),
        seatsTaken: classGroups.seatsTaken,
        seatsOver: classGroups.seatsOver,
        capacity: classGroups.capacity,
        percent: sql<number>`${almostFullPercent()}`.mapWith(Number),
      })
      .from(classGroups)
      .innerJoin(courses, eq(courses.id, classGroups.courseId))
      .innerJoin(academicPeriods, eq(academicPeriods.id, classGroups.academicPeriodId))
      .where(eq(classGroups.id, classGroupId))
      .limit(1);
    if (!facts) return;

    const recipients = await recipientsOf(tx);
    await insertOutboxEmails(
      tx,
      almostFullEmails(
        {
          classGroupId,
          code: facts.code,
          courseName: facts.courseName,
          periodName: facts.periodName,
          slots: scheduleOf(facts.slots),
          seatsTaken: facts.seatsTaken + facts.seatsOver,
          capacity: facts.capacity,
          percent: facts.percent,
          classGroupUrl: `${this.backofficeUrl.replace(/\/+$/, "")}/backoffice/class-groups/${classGroupId}`,
        },
        recipients,
        // The mark's instant tells a second crossing (after a capacity
        // raise re-armed it) from the first.
        String(marked.notifiedAt.getTime()),
      ),
    );
  }
}

/** The jsonb slots of the entry run, as the e-mail carries them; anything else reads as no schedule. */
function scheduleOf(value: unknown): EmailScheduleSlot[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (slot): slot is EmailScheduleSlot =>
      typeof slot === "object" &&
      slot !== null &&
      typeof (slot as EmailScheduleSlot).weekday === "string" &&
      typeof (slot as EmailScheduleSlot).startTime === "string" &&
      typeof (slot as EmailScheduleSlot).endTime === "string",
  );
}
