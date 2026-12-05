import * as schema from "@ooc/db";
import {
  academicPeriods,
  auditLog,
  classGroupModules,
  classGroups,
  courses,
  enrollments,
  planPrices,
  plans,
  students,
  supervisionAssignments,
  teachers,
} from "@ooc/db";
import { blockWindow } from "@ooc/domain";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, isNull, sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { DrizzleSupervisionAssignmentRepository } from "./DrizzleSupervisionAssignmentRepository.js";

/**
 * Supervision assignments (OOC-169) against a real, migrated Postgres: which
 * runs are assignable, the student count and the live supervisors of each,
 * the idempotent change with one audit entry, and the staff accounts that can
 * be offered. Every test runs inside a transaction that is always rolled back.
 */

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required: this suite exercises supervision assignments against a real, migrated Postgres.");
}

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

async function inRolledBackTransaction(fn: (tx: Db) => Promise<void>): Promise<void> {
  await db
    .transaction(async (tx) => {
      await fn(tx as unknown as Db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

const MARIA = "ooc169-maria";
const COORD = "ooc169-coord";
const BANNED = "ooc169-banned";
const ERASED = "ooc169-erased";
const PUPIL = "ooc169-pupil";
const PERIOD = "018f2b5c-1690-7000-8000-000000000001";
const COURSE = "018f2b5c-1690-7000-8000-000000000002";
const GROUP = "018f2b5c-1690-7000-8000-000000000003";
const RUN = "018f2b5c-1690-7000-8000-000000000004";
const ANA = "018f2b5c-1690-7000-8000-000000000005";
const PLAN = "018f2b5c-1690-7000-8000-000000000006";
const PLAN_PRICE = "018f2b5c-1690-7000-8000-000000000007";

async function seed(tx: Db) {
  await tx.execute(
    sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "banned", "deletedAt", "createdAt", "updatedAt")
        values (${MARIA}, 'María Supervisora', 'ooc169.maria@test.local', true, 'academic_supervisor', false, null, now(), now()),
               (${COORD}, 'Coordinación', 'ooc169.coord@test.local', true, 'admin', false, null, now(), now()),
               (${BANNED}, 'Bloqueada', 'ooc169.banned@test.local', true, 'academic_supervisor', true, null, now(), now()),
               (${ERASED}, 'Eliminada', 'ooc169.erased@test.local', true, 'academic_supervisor', false, now(), now(), now()),
               (${PUPIL}, 'Alumno', 'ooc169.pupil@test.local', true, 'student', false, null, now(), now())`,
  );
  await tx.insert(academicPeriods).values({
    id: PERIOD,
    name: "Diciembre (OOC-169)",
    startsOn: new Date("2026-12-01T05:00:00.000Z"),
    endsOn: new Date("2026-12-31T05:00:00.000Z"),
  });
  await tx.insert(courses).values({ id: COURSE, name: "Inglés (OOC-169)", language: "Inglés", minAge: 12 });
  await tx.insert(plans).values({ id: PLAN, courseId: COURSE, name: "Paquete completo" });
  await tx.insert(planPrices).values({ id: PLAN_PRICE, planId: PLAN, amountCents: 15000 });
  await tx.insert(teachers).values({
    id: ANA,
    firstName: "Ana",
    lastName: "Docente",
    email: "91690001@test.local",
    nationalIdType: "DNI",
    nationalId: "91690001",
    phone: "+51900000000",
    nationality: "PE",
    addressLine: "Av. Siempre Viva 1",
    city: "Lima",
    country: "PE",
  });
  await tx.insert(classGroups).values({
    id: GROUP,
    courseId: COURSE,
    academicPeriodId: PERIOD,
    schedule: "",
    code: "A-16901",
    startsOn: new Date("2026-12-01T05:00:00.000Z"),
    endsOn: new Date("2026-12-31T05:00:00.000Z"),
    capacity: 30,
    seatsTaken: 0,
    status: "enrolling",
  });
  await tx.insert(classGroupModules).values({
    id: RUN,
    classGroupId: GROUP,
    module: 1,
    teacherId: ANA,
    slots: [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }],
  });
}

async function seat(tx: Db, tag: string, seatStatus: "confirmed" | "reserved") {
  const [student] = await tx
    .insert(students)
    .values({
      firstName: "Alumno",
      lastName: tag,
      nationalIdType: "DNI",
      nationalId: `S169${tag}`,
      email: `s169.${tag}@gmail.com`,
      phone: "+51900000000",
      birthDate: new Date("2000-01-01T00:00:00.000Z"),
      country: "PE",
      city: "Lima",
    })
    .returning({ id: students.id });
  await tx.insert(enrollments).values({
    studentId: student!.id,
    classGroupId: GROUP,
    classGroupModuleId: RUN,
    planPriceId: PLAN_PRICE,
    seatStatus,
  });
}

const liveRows = (tx: Db) =>
  tx.select().from(supervisionAssignments).where(and(eq(supervisionAssignments.classGroupModuleId, RUN), isNull(supervisionAssignments.deletedAt)));

describe("DrizzleSupervisionAssignmentRepository", () => {
  it("lists an assignable run with its confirmed seats and live supervisors", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await seat(tx, "a", "confirmed");
      await seat(tx, "b", "confirmed");
      await seat(tx, "c", "reserved");
      const repo = new DrizzleSupervisionAssignmentRepository(tx);
      await repo.change({ actorId: COORD, supervisorUserId: MARIA, add: [RUN], remove: [] });

      const { items } = await repo.assignableRuns({ periodId: PERIOD, page: 1, pageSize: 50 });
      expect(items).toHaveLength(1);
      expect(items[0]).toMatchObject({
        classGroupModuleId: RUN,
        classGroupCode: "A-16901",
        classGroupStatus: "enrolling",
        courseName: "Inglés (OOC-169)",
        periodName: "Diciembre (OOC-169)",
        teacherId: ANA,
        teacherName: "Ana Docente",
        module: 1,
        studentCount: 2,
        supervisors: [{ userId: MARIA, name: "María Supervisora", role: "academic_supervisor", profileId: null }],
      });
      expect((await repo.assignableRuns({ periodId: PERIOD, supervisorUserId: MARIA, page: 1, pageSize: 50 })).total).toBe(1);
      expect((await repo.assignableRuns({ periodId: PERIOD, unassigned: true, page: 1, pageSize: 50 })).total).toBe(0);
    });
  });

  it("filters by supervision block with the agenda's rule", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionAssignmentRepository(tx);
      // The run is Monday 19:00–20:30: nearest 19:00, and it still covers 20:10.
      const blocks = ["07:00", "09:30", "17:45", "19:00", "20:10", "21:20"];
      const totalIn = async (block: string) =>
        (await repo.assignableRuns({ periodId: PERIOD, block: blockWindow(blocks, block)!, page: 1, pageSize: 50 })).total;
      expect(await totalIn("19:00")).toBe(1);
      expect(await totalIn("20:10")).toBe(1);
      expect(await totalIn("17:45")).toBe(0);
      expect(await totalIn("21:20")).toBe(0);
      expect(await totalIn("07:00")).toBe(0);
    });
  });

  it("does not offer a run of a closed, retired, erased or demo class group, nor a retired run, and keeps the row", async () => {
    const cases: [string, (tx: Db) => Promise<unknown>][] = [
      ["closed", (tx) => tx.update(classGroups).set({ status: "closed" }).where(eq(classGroups.id, GROUP))],
      ["retired", (tx) => tx.update(classGroups).set({ deletedAt: new Date() }).where(eq(classGroups.id, GROUP))],
      ["erased", (tx) => tx.update(classGroups).set({ erasedAt: new Date(), deletedAt: new Date() }).where(eq(classGroups.id, GROUP))],
      ["demo", (tx) => tx.update(classGroups).set({ isDemo: true }).where(eq(classGroups.id, GROUP))],
      ["run retired", (tx) => tx.update(classGroupModules).set({ deletedAt: new Date() }).where(eq(classGroupModules.id, RUN))],
    ];
    for (const [label, apply] of cases) {
      await inRolledBackTransaction(async (tx) => {
        await seed(tx);
        const repo = new DrizzleSupervisionAssignmentRepository(tx);
        await repo.change({ actorId: COORD, supervisorUserId: MARIA, add: [RUN], remove: [] });
        await apply(tx);
        expect((await repo.assignableRuns({ periodId: PERIOD, page: 1, pageSize: 50 })).total, label).toBe(0);
        expect([...(await repo.assignableRunIds([RUN]))], label).toEqual([]);
        expect(await liveRows(tx), label).toHaveLength(1);
      });
    }
  });

  it("is idempotent and writes one audit entry per change", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionAssignmentRepository(tx);
      expect(await repo.change({ actorId: COORD, supervisorUserId: MARIA, add: [RUN], remove: [] })).toEqual({
        added: [RUN],
        removed: [],
      });
      expect(await repo.change({ actorId: COORD, supervisorUserId: MARIA, add: [RUN], remove: [] })).toEqual({
        added: [],
        removed: [],
      });
      expect(await liveRows(tx)).toHaveLength(1);
      const entries = await tx.select().from(auditLog).where(eq(auditLog.action, "supervision.assignment.changed"));
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        actorId: COORD,
        targetId: MARIA,
        metadata: { supervisorUserId: MARIA, added: [RUN], removed: [] },
      });
    });
  });

  it("takes an assignment back by retiring the live row", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionAssignmentRepository(tx);
      await repo.change({ actorId: COORD, supervisorUserId: MARIA, add: [RUN], remove: [] });
      expect(await repo.change({ actorId: COORD, supervisorUserId: MARIA, add: [], remove: [RUN] })).toEqual({
        added: [],
        removed: [RUN],
      });
      expect(await liveRows(tx)).toHaveLength(0);
      const rows = await tx.select().from(supervisionAssignments).where(eq(supervisionAssignments.classGroupModuleId, RUN));
      expect(rows).toHaveLength(1);
      expect(rows[0]!.deletedAt).not.toBeNull();
      expect((await repo.assignableRuns({ periodId: PERIOD, unassigned: true, page: 1, pageSize: 50 })).total).toBe(1);
    });
  });

  it("offers live staff accounts only", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionAssignmentRepository(tx);
      const ids = (await repo.staffAccounts()).map((account) => account.userId);
      expect(ids).toEqual(expect.arrayContaining([MARIA, COORD]));
      expect(ids).not.toContain(BANNED);
      expect(ids).not.toContain(ERASED);
      expect(ids).not.toContain(PUPIL);
      expect(await repo.staffAccount(BANNED)).toBeNull();
      expect(await repo.staffAccount(MARIA)).toMatchObject({ name: "María Supervisora", role: "academic_supervisor" });
    });
  });

  it("lists a blocked or eliminated supervisor as an inactive account", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionAssignmentRepository(tx);
      await repo.change({ actorId: COORD, supervisorUserId: MARIA, add: [RUN], remove: [] });
      await tx.execute(sql`update "user" set "banned" = true where "id" = ${MARIA}`);
      const { items } = await repo.assignableRuns({ periodId: PERIOD, page: 1, pageSize: 50 });
      expect(items[0]!.supervisors).toMatchObject([{ userId: MARIA, active: false }]);
    });
  });
});
