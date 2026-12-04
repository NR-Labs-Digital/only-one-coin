import { randomUUID } from "node:crypto";
import * as schema from "@ooc/db";
import { academicPeriods, classGroups, courses, outbox, platformSettings } from "@ooc/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { seedModuleRuns } from "@/tests/fixtures/classGroupModules.js";
import { DrizzleSeatHoldRepository } from "@/infra/persistence/enrollment/DrizzleSeatHoldRepository.js";
import { DrizzleClassGroupRepository } from "./DrizzleClassGroupRepository.js";
import { CountAlmostFullClassGroupsQuery, ListClassGroupsQuery } from "./ListClassGroupsQuery.js";
import { ClassGroupAlmostFullAlert } from "./almostFullAlert.js";

/**
 * The almost-full alert (OOC-216), in SQL: the team is e-mailed once, in the
 * seat's transaction, when the seats a class group holds reach
 * `class_group_almost_full_percent` of its capacity — to every live account
 * whose cargo holds `catalog.almost_full_alerts`, and to nobody else. Raising
 * the capacity back below the threshold re-arms it. The list's badge and the
 * menu's count read the same predicate.
 *
 * Runs with `pnpm test:api:db`, inside transactions that are always rolled back.
 */

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required: this suite exercises the alert against a real, migrated Postgres.");
}

const DAY = 24 * 60 * 60 * 1000;
const PERIOD = "018f2b5c-8216-7000-8000-000000000001";
const COURSE = "018f2b5c-8216-7000-8000-000000000002";
const GROUP = "018f2b5c-8216-7000-8000-000000000011";
const DEMO_GROUP = "018f2b5c-8216-7000-8000-000000000012";
const SLOTS = [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }];
const alert = new ClassGroupAlmostFullAlert("https://backoffice.example.test/");

let pool: pg.Pool;
let db: Db;

beforeAll(() => {
  pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
  db = drizzle(pool, { schema, casing: "snake_case" });
});
afterAll(async () => {
  await pool.end();
});

class RollBack extends Error {}

async function rolledBack(fn: (tx: Db) => Promise<void>): Promise<void> {
  await db
    .transaction(async (tx) => {
      await fn(tx as unknown as Db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

interface Accounts {
  admin: string;
  master: string;
  custom: string;
  sales: string;
  bannedAdmin: string;
  retiredAdmin: string;
}

/** A board cargo's row, created or reused, holding exactly `permissions`. */
async function boardProfile(tx: Db, role: string, permissions: string[]): Promise<void> {
  const rows = await tx.execute<{ id: string }>(sql`
    insert into staff_profiles (id, role_key) values (${randomUUID()}, ${role})
    on conflict (role_key) do update set deleted_at = null
    returning id`);
  const id = rows.rows[0]!.id;
  await tx.execute(sql`delete from staff_profile_permissions where profile_id = ${id}`);
  for (const permission of permissions) {
    await tx.execute(sql`insert into staff_profile_permissions (profile_id, permission) values (${id}, ${permission})`);
  }
}

async function account(tx: Db, role: string, extra: { banned?: boolean; retired?: boolean; profileId?: string } = {}): Promise<string> {
  const id = randomUUID();
  await tx.execute(sql`
    insert into "user" ("id", "name", "email", "emailVerified", "role", "banned", "deletedAt", "profile_id", "createdAt", "updatedAt")
    values (${id}, 'Lucía Ramírez', ${`ooc216-${id}@example.com`}, true, ${role}, ${extra.banned ?? false},
            ${extra.retired ? new Date() : null}, ${extra.profileId ?? null}, now(), now())`);
  return id;
}

async function seed(tx: Db, capacity = 5): Promise<Accounts> {
  const now = Date.now();
  await tx.update(platformSettings).set({ classGroupAlmostFullPercent: 80 });
  await tx.insert(academicPeriods).values({
    id: PERIOD,
    name: "Ciclo (almost full)",
    startsOn: new Date(now - 30 * DAY),
    endsOn: new Date(now + 90 * DAY),
  });
  await tx.insert(courses).values({ id: COURSE, name: "Curso (almost full)", language: "Lengua de prueba", minAge: 12 });
  const group = (id: string, code: string, isDemo: boolean) => ({
    id,
    courseId: COURSE,
    academicPeriodId: PERIOD,
    schedule: "",
    slots: SLOTS,
    code,
    startsOn: new Date(now + 7 * DAY),
    endsOn: new Date(now + 60 * DAY),
    capacity,
    seatsTaken: 0,
    status: "enrolling",
    isDemo,
  });
  // The demo one on another weekday, so it is never the other's sibling.
  await tx.insert(classGroups).values([
    group(GROUP, "A-AF-1", false),
    { ...group(DEMO_GROUP, "A-AF-2", true), slots: [{ weekday: "sat", startTime: "09:00", endTime: "10:30" }] },
  ]);
  await seedModuleRuns(tx);

  await boardProfile(tx, "admin", ["catalog.view", "catalog.almost_full_alerts"]);
  await boardProfile(tx, "sales", ["catalog.view"]);
  const customProfile = randomUUID();
  await tx.execute(sql`insert into staff_profiles (id, name) values (${customProfile}, ${`Coordinación ${customProfile}`})`);
  await tx.execute(
    sql`insert into staff_profile_permissions (profile_id, permission) values (${customProfile}, 'catalog.almost_full_alerts')`,
  );
  return {
    admin: await account(tx, "admin"),
    master: await account(tx, "master"),
    custom: await account(tx, "custom", { profileId: customProfile }),
    sales: await account(tx, "sales"),
    bannedAdmin: await account(tx, "admin", { banned: true }),
    retiredAdmin: await account(tx, "admin", { retired: true }),
  };
}

async function claim(tx: Db, classGroupId = GROUP): Promise<void> {
  const result = await new DrizzleSeatHoldRepository(tx, alert).claim({ classGroupId, origin: "web", holdMinutes: 15 });
  expect(result.kind).toBe("held");
}

/** The alert's rows for the accounts of this test — other suites' accounts may share the database. */
async function alertRows(tx: Db, accounts: Accounts) {
  const ids = Object.values(accounts);
  const rows = await tx
    .select({ recipient: outbox.recipient, dedupeKey: outbox.dedupeKey, locale: outbox.locale, vars: outbox.vars })
    .from(outbox)
    .where(and(eq(outbox.templateKey, "class_group_almost_full")));
  return rows.filter((row) => ids.some((id) => row.dedupeKey.endsWith(`:${id}`)));
}

describe("almost-full class group alert (OOC-216)", () => {
  it("e-mails, once, every live account whose cargo holds the permission when a seat crosses the threshold", async () => {
    await rolledBack(async (tx) => {
      const accounts = await seed(tx);

      // 3 of 5 is 60%: nothing yet.
      for (let i = 0; i < 3; i++) await claim(tx);
      expect(await alertRows(tx, accounts)).toEqual([]);

      // The 4th seat is 80%: the threshold, inclusive.
      await claim(tx);
      const rows = await alertRows(tx, accounts);
      expect(rows.map((row) => row.dedupeKey.split(":").pop()).sort()).toEqual(
        [accounts.admin, accounts.master, accounts.custom].sort(),
      );
      expect(rows[0]!.locale).toBe("es-PE");
      expect(rows[0]!.vars).toMatchObject({
        recipientName: "Lucía",
        courseName: "Curso (almost full)",
        classGroupCode: "A-AF-1",
        periodName: "Ciclo (almost full)",
        slots: SLOTS,
        seatsTaken: 4,
        capacity: 5,
        percent: 80,
        classGroupUrl: `https://backoffice.example.test/backoffice/class-groups/${GROUP}`,
      });

      // The 5th seat is still almost full, and already told.
      await claim(tx);
      expect(await alertRows(tx, accounts)).toHaveLength(3);
    });
  });

  it("never alerts about a demo class group", async () => {
    await rolledBack(async (tx) => {
      const accounts = await seed(tx, 1);
      await tx.update(classGroups).set({ seatsTaken: 1 }).where(eq(classGroups.id, DEMO_GROUP));
      await alert.afterSeatTaken(tx as never, DEMO_GROUP);
      expect(await alertRows(tx, accounts)).toEqual([]);
      const [row] = await tx
        .select({ notifiedAt: classGroups.almostFullNotifiedAt })
        .from(classGroups)
        .where(eq(classGroups.id, DEMO_GROUP));
      expect(row!.notifiedAt).toBeNull();
    });
  });

  it("re-arms when the capacity is raised back below the threshold, and only then", async () => {
    await rolledBack(async (tx) => {
      const accounts = await seed(tx);
      for (let i = 0; i < 4; i++) await claim(tx);
      expect(await alertRows(tx, accounts)).toHaveLength(3);

      const repository = new DrizzleClassGroupRepository(tx);
      const save = async (capacity: number) => {
        const group = (await repository.findById(GROUP))!;
        group.update({ capacity });
        await repository.update(group);
        const [row] = await tx
          .select({ notifiedAt: classGroups.almostFullNotifiedAt })
          .from(classGroups)
          .where(eq(classGroups.id, GROUP));
        return row!.notifiedAt;
      };

      // 4 of 5 → 4 of 5: an edit that is not a raise keeps the mark.
      expect(await save(5)).not.toBeNull();
      // 4 of 5 → 4 of 10 (40%): re-armed.
      expect(await save(10)).toBeNull();

      // Back to 80% (8 of 10): a second e-mail, under a new key.
      for (let i = 0; i < 4; i++) await claim(tx);
      const rows = await alertRows(tx, accounts);
      expect(rows).toHaveLength(6);
      expect(new Set(rows.map((row) => row.dedupeKey)).size).toBe(6);
    });
  });

  it("marks the class group on the list and counts it for the menu", async () => {
    await rolledBack(async (tx) => {
      await seed(tx);
      const before = await new CountAlmostFullClassGroupsQuery(tx).run();
      for (let i = 0; i < 4; i++) await claim(tx);

      const [item] = await new ListClassGroupsQuery(tx).run({ id: GROUP });
      expect(item!.almostFull).toBe(true);
      expect(await new CountAlmostFullClassGroupsQuery(tx).run()).toBe(before + 1);

      // Only a class group still selling counts: running ones sell no more seats.
      await tx.update(classGroups).set({ status: "in_progress" }).where(inArray(classGroups.id, [GROUP]));
      const [running] = await new ListClassGroupsQuery(tx).run({ id: GROUP });
      expect(running!.almostFull).toBe(false);
      await tx.update(classGroups).set({ status: "finished" }).where(inArray(classGroups.id, [GROUP]));
      const [finished] = await new ListClassGroupsQuery(tx).run({ id: GROUP });
      expect(finished!.almostFull).toBe(false);
    });
  });

  it("is not almost full under a retired course", async () => {
    await rolledBack(async (tx) => {
      await seed(tx);
      for (let i = 0; i < 4; i++) await claim(tx);
      await tx.update(courses).set({ deletedAt: new Date() }).where(eq(courses.id, COURSE));
      const [item] = await new ListClassGroupsQuery(tx).run({ id: GROUP });
      expect(item!.almostFull).toBe(false);
    });
  });

  it("tells the team when a capacity cut lands the class group above the threshold", async () => {
    await rolledBack(async (tx) => {
      const accounts = await seed(tx);
      // 3 of 5 is 60%: nothing yet.
      for (let i = 0; i < 3; i++) await claim(tx);
      expect(await alertRows(tx, accounts)).toEqual([]);

      // Cut to exactly full: no seat will ever be taken again, so the edit tells.
      const repository = new DrizzleClassGroupRepository(tx, alert);
      const group = (await repository.findById(GROUP))!;
      group.update({ capacity: 3 });
      await repository.update(group);
      const rows = await alertRows(tx, accounts);
      expect(rows).toHaveLength(3);
      expect(rows[0]!.vars).toMatchObject({ seatsTaken: 3, capacity: 3 });
    });
  });
});
