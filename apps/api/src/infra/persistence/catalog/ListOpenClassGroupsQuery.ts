import { academicPeriods, classGroups, courses, planPrices, plans } from "@ooc/db";
import { and, asc, desc, eq, isNull, lte, sql } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { sellableClassGroup } from "./sellableClassGroup.js";
import { outerEntrySlots } from "./classGroupModuleSql.js";
import { outerClassGroupPlanIds, outerClassGroupSellsPlan } from "./classGroupPlanSql.js";

export interface OpenClassGroupResult {
  id: string;
  /** Shown next to the hour, so siblings of one schedule can be told apart (OOC-145). */
  code: string;
  courseId: string;
  academicPeriodId: string;
  courseName: string;
  academicPeriodName: string;
  schedule: string;
  /** WeeklySlot[] as stored (jsonb) — the route's response schema names the shape. */
  slots: unknown;
  startsOn: string;
  endsOn: string | null;
  capacity: number;
  seatsTaken: number;
  seatsOver: number;
  status: string;
  /** The plans it sells as picked (OOC-219), empty = all — the picker groups siblings with it. */
  planIds: string[];
  planId: string;
  planName: string;
  planPriceId: string;
  amountCents: number;
}

/**
 * Read-only listing for the manual enrollment form's class group picker —
 * outside packages/domain for the same reason as SearchStudentsQuery: no
 * invariant to protect, only a join to shape. Filters server-side to
 * on sale (`sellableClassGroup`: enrolling, not retired, inside its
 * enrollment window, its period and course not retired). Full class groups
 * are listed too since OOC-155: staff may enroll above capacity after an
 * explicit confirmation, and the picker shows `seatsTaken`/`seatsOver` so the
 * screen knows when to ask. The seat itself is still decided by the atomic
 * UPDATE (takeManualSeat), never by this read.
 *
 * One plan per course, matching apps/app/.../new-enrollment-form.tsx's
 * existing assumption (it already picks "the" plan for a course, not a
 * list). Documented simplification, not a business rule: a course with more
 * than one plan (Plano Básico vs Completo) only ever surfaces its most
 * recently created plan and that plan's current price here — among the
 * plans the class group sells (OOC-219).
 */
export class ListOpenClassGroupsQuery {
  constructor(private readonly db: Db) {}

  async run(): Promise<OpenClassGroupResult[]> {
    const rows = await this.db
      .select({
        id: classGroups.id,
        code: classGroups.code,
        courseId: classGroups.courseId,
        academicPeriodId: classGroups.academicPeriodId,
        courseName: courses.name,
        academicPeriodName: academicPeriods.name,
        schedule: classGroups.schedule,
        // The entry run's week — where the student being enrolled starts (OOC-156).
        slots: outerEntrySlots(),
        startsOn: classGroups.startsOn,
        endsOn: classGroups.endsOn,
        capacity: classGroups.capacity,
        seatsTaken: classGroups.seatsTaken,
        seatsOver: classGroups.seatsOver,
        status: classGroups.status,
        planIds: outerClassGroupPlanIds(),
        planId: plans.id,
        planName: plans.name,
        planPriceId: planPrices.id,
        amountCents: planPrices.amountCents,
      })
      .from(classGroups)
      .innerJoin(courses, eq(classGroups.courseId, courses.id))
      .innerJoin(academicPeriods, eq(classGroups.academicPeriodId, academicPeriods.id))
      .innerJoin(plans, eq(plans.courseId, courses.id))
      .innerJoin(planPrices, and(eq(planPrices.planId, plans.id), lte(planPrices.validFrom, sql`now()`)))
      // Every table joined here is part of the offer being listed, so a
      // retired row on any of them takes the class group out (CLAUDE.md §6):
      // course and period through sellableClassGroup, the plan here.
      // Only a plan the class group sells (OOC-219).
      .where(and(sellableClassGroup(), isNull(plans.deletedAt), outerClassGroupSellsPlan(sql`${plans.id}`)))
      .orderBy(asc(courses.name), asc(classGroups.code), desc(plans.createdAt), desc(planPrices.validFrom));

    // The joins above can produce more than one row per class_group when a
    // course has multiple plans or a plan has price history — ordering puts
    // the freshest plan/price first, so the first row seen per id wins.
    const seen = new Set<string>();
    const result: OpenClassGroupResult[] = [];

    for (const row of rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      // The start is never null here: sellableClassGroup excludes drafts, and the
      // 0018/0096 check forbids a non-draft without it. The end is optional (OOC-218).
      result.push({ ...row, startsOn: row.startsOn!.toISOString(), endsOn: row.endsOn?.toISOString() ?? null });
    }

    return result;
  }
}
