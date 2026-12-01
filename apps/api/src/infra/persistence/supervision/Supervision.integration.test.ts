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
  supervisionScores,
  teachers,
} from "@ooc/db";
import { SupervisionAlreadyRecordedError, type SupervisionFields } from "@ooc/domain";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { DrizzleSupervisionRepository } from "./DrizzleSupervisionRepository.js";

/**
 * Class supervisions (OOC-168) against a real, migrated Postgres: which module
 * runs can be supervised, the supervision written with its ratings and audit
 * entry, the one-per-day rule, a correction after the class group closed, the
 * teacher frozen at the record, and each supervisor's own list. Every test
 * runs inside a transaction that is always rolled back.
 */

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required: this suite exercises class supervisions against a real, migrated Postgres.");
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

const MARIA = "ooc168-maria";
const LUCIA = "ooc168-lucia";
const PERIOD = "018f2b5c-1680-7000-8000-000000000001";
const COURSE = "018f2b5c-1680-7000-8000-000000000002";
const GROUP = "018f2b5c-1680-7000-8000-000000000003";
const RUN = "018f2b5c-1680-7000-8000-000000000004";
const ANA = "018f2b5c-1680-7000-8000-000000000005";
const BETO = "018f2b5c-1680-7000-8000-000000000006";

const teacher = (id: string, firstName: string, nationalId: string) => ({
  id,
  firstName,
  lastName: "Docente",
  email: `${nationalId}@test.local`,
  nationalIdType: "DNI" as const,
  nationalId,
  phone: "+51900000000",
  nationality: "PE",
  addressLine: "Av. Siempre Viva 1",
  city: "Lima",
  country: "PE",
});

async function seed(tx: Db) {
  await tx.execute(
    sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt")
        values (${MARIA}, 'María Supervisora', 'ooc168.maria@test.local', true, 'academic_supervisor', now(), now()),
               (${LUCIA}, 'Lucía Supervisora', 'ooc168.lucia@test.local', true, 'academic_supervisor', now(), now())`,
  );
  await tx.insert(academicPeriods).values({
    id: PERIOD,
    name: "Diciembre (OOC-168)",
    startsOn: new Date("2026-12-01T05:00:00.000Z"),
    endsOn: new Date("2026-12-31T05:00:00.000Z"),
  });
  await tx.insert(courses).values({ id: COURSE, name: "Inglés (OOC-168)", language: "Inglés", minAge: 12 });
  await tx.insert(teachers).values([teacher(ANA, "Ana", "91680001"), teacher(BETO, "Beto", "91680002")]);
  await tx.insert(classGroups).values({
    id: GROUP,
    courseId: COURSE,
    academicPeriodId: PERIOD,
    schedule: "",
    code: "A-16801",
    startsOn: new Date("2026-12-01T05:00:00.000Z"),
    endsOn: new Date("2026-12-31T05:00:00.000Z"),
    capacity: 30,
    seatsTaken: 0,
    status: "in_progress",
  });
  await tx.insert(classGroupModules).values({
    id: RUN,
    classGroupId: GROUP,
    module: 2,
    teacherId: ANA,
    slots: [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }],
  });
  // Both supervise the run (OOC-169): only an assigned run is supervisable.
  await tx.insert(supervisionAssignments).values([
    { supervisorUserId: MARIA, classGroupModuleId: RUN, assignedByUserId: MARIA },
    { supervisorUserId: LUCIA, classGroupModuleId: RUN, assignedByUserId: MARIA },
  ]);
}

const KEYS = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "D1", "D2", "D3", "D4", "E1", "E2", "E3", "E4"];

function fields(overrides: Partial<SupervisionFields> = {}): SupervisionFields {
  return {
    sessionDate: "2026-11-30",
    sessionNumber: 3,
    studentsConnected: 18,
    classroomCount: 2,
    deviceIssues: ["none"],
    arrival: "on_time",
    requiresFollowUp: false,
    positiveNotes: "Buena dinámica.",
    improvementNotes: null,
    scores: Object.fromEntries(KEYS.map((key) => [key, 4])),
    ...overrides,
  };
}

async function recorded(repo: DrizzleSupervisionRepository, supervisorUserId: string, overrides: Partial<SupervisionFields> = {}) {
  const form = (await repo.currentForm())!;
  const run = (await repo.supervisableRun(RUN, supervisorUserId))!;
  return repo.create({ form, run, supervisorUserId, fields: fields(overrides) });
}

describe("DrizzleSupervisionRepository", () => {
  it("offers a supervisor only the runs assigned to her (OOC-169)", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      await tx
        .update(supervisionAssignments)
        .set({ deletedAt: new Date() })
        .where(eq(supervisionAssignments.supervisorUserId, LUCIA));
      expect(await repo.supervisableRun(RUN, LUCIA)).toBeNull();
      expect((await repo.supervisableRuns(LUCIA)).map((run) => run.classGroupModuleId)).not.toContain(RUN);
      expect(await repo.supervisableRun(RUN, MARIA)).not.toBeNull();
    });
  });

  it("keeps a supervision readable and correctable after the assignment is taken back (OOC-169)", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      const { id } = await recorded(repo, MARIA);
      await tx.update(supervisionAssignments).set({ deletedAt: new Date() });
      await repo.update({ id, actorId: MARIA, fields: fields({ arrival: "early" }), changed: ["arrival"] });
      expect(await repo.findById(id)).toMatchObject({ arrival: "early", supervisorUserId: MARIA });
    });
  });

  it("reads the 2027 form seeded by the migration", async () => {
    const form = await new DrizzleSupervisionRepository(db).currentForm();
    expect(form?.version).toBe("2027");
    expect(form?.groups.flatMap((group) => group.criteria.map((criterion) => criterion.key))).toEqual(KEYS);
  });

  it("offers a run with a teacher in a class group in progress or finished, and nothing else", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      expect(await repo.supervisableRun(RUN, MARIA)).toMatchObject({
        classGroupCode: "A-16801",
        courseName: "Inglés (OOC-168)",
        periodName: "Diciembre (OOC-168)",
        teacherId: ANA,
        teacherName: "Ana Docente",
        module: 2,
      });
      expect((await repo.supervisableRuns(MARIA)).map((run) => run.classGroupModuleId)).toContain(RUN);

      await tx.update(classGroups).set({ status: "finished" }).where(eq(classGroups.id, GROUP));
      expect(await repo.supervisableRun(RUN, MARIA)).not.toBeNull();

      await tx.update(classGroups).set({ status: "closed" }).where(eq(classGroups.id, GROUP));
      expect(await repo.supervisableRun(RUN, MARIA)).toBeNull();
      expect((await repo.supervisableRuns(MARIA)).map((run) => run.classGroupModuleId)).not.toContain(RUN);
    });
  });

  it("leaves out a run with no teacher and a demo class group", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      await tx.update(classGroupModules).set({ teacherId: null }).where(eq(classGroupModules.id, RUN));
      expect(await repo.supervisableRun(RUN, MARIA)).toBeNull();
      await tx.update(classGroupModules).set({ teacherId: ANA }).where(eq(classGroupModules.id, RUN));
      await tx.update(classGroups).set({ isDemo: true }).where(eq(classGroups.id, GROUP));
      expect(await repo.supervisableRun(RUN, MARIA)).toBeNull();
    });
  });

  it("writes the supervision, its fifteen ratings and an audit entry with no rating", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      const { id } = await recorded(repo, MARIA);

      const record = await repo.findById(id);
      expect(record).toMatchObject({
        supervisorUserId: MARIA,
        supervisorName: "María Supervisora",
        teacherId: ANA,
        formVersion: "2027",
        sessionDate: "2026-11-30",
        deviceIssues: ["none"],
        scores: fields().scores,
      });
      const ratings = await tx.select().from(supervisionScores).where(eq(supervisionScores.supervisionId, id));
      expect(ratings).toHaveLength(15);
      const [entry] = await tx.select().from(auditLog).where(eq(auditLog.targetId, id));
      expect(entry).toMatchObject({
        actorId: MARIA,
        action: "supervision.recorded",
        metadata: { supervisionId: id, classGroupModuleId: RUN, teacherId: ANA },
      });
    });
  });

  it("refuses a second supervision of the same run and day by the same supervisor, not by another", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      await recorded(repo, MARIA);
      await expect(recorded(repo, LUCIA)).resolves.toMatchObject({ id: expect.any(String) });
      // The failed insert would abort the outer transaction: run it in a savepoint.
      await expect(
        tx.transaction(async (inner) => {
          await recorded(new DrizzleSupervisionRepository(inner as unknown as Db), MARIA);
        }),
      ).rejects.toBeInstanceOf(SupervisionAlreadyRecordedError);
    });
  });

  it("corrects after the class group closed, replacing the ratings and naming the fields", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      const { id } = await recorded(repo, MARIA);
      await tx.update(classGroups).set({ status: "closed" }).where(eq(classGroups.id, GROUP));

      const corrected = fields({ arrival: "late_major", scores: { ...fields().scores, E3: 2 } });
      await repo.update({ id, actorId: LUCIA, fields: corrected, changed: ["arrival", "scores"] });

      expect(await repo.findById(id)).toMatchObject({ arrival: "late_major", scores: corrected.scores });
      const entries = await tx.select().from(auditLog).where(eq(auditLog.action, "supervision.updated"));
      expect(entries).toEqual([
        expect.objectContaining({ actorId: LUCIA, targetId: id, metadata: { supervisionId: id, fields: ["arrival", "scores"] } }),
      ]);
    });
  });

  it("keeps the teacher of the day when the run changes teacher later", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      const { id } = await recorded(repo, MARIA);
      await tx.update(classGroupModules).set({ teacherId: BETO, module: 3 }).where(eq(classGroupModules.id, RUN));
      expect(await repo.findById(id)).toMatchObject({ teacherId: ANA, teacherName: "Ana Docente", module: 2 });
    });
  });

  it("lists a supervisor's own, newest class day first, and everyone's with no supervisor", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      const older = await recorded(repo, MARIA, { sessionDate: "2026-11-23" });
      const newer = await recorded(repo, MARIA, { sessionDate: "2026-11-30" });
      const hers = await recorded(repo, LUCIA, { sessionDate: "2026-11-30" });

      const own = await repo.list({ supervisorUserId: MARIA, page: 1, pageSize: 50 });
      expect(own.items.map((item) => item.id)).toEqual([newer.id, older.id]);
      expect(own.total).toBe(2);

      const all = await repo.list({ supervisorUserId: null, page: 1, pageSize: 50 });
      expect(all.items.map((item) => item.id)).toEqual(expect.arrayContaining([newer.id, older.id, hers.id]));

      const second = await repo.list({ supervisorUserId: MARIA, page: 2, pageSize: 1 });
      expect(second.items.map((item) => item.id)).toEqual([older.id]);
    });
  });
});

const PLAN = "018f2b5c-1720-7000-8000-000000000001";
const PLAN_PRICE = "018f2b5c-1720-7000-8000-000000000002";

/** One confirmed seat in the run: the agenda shows only runs with a student (OOC-172). */
async function seat(tx: Db) {
  await tx.insert(plans).values({ id: PLAN, courseId: COURSE, name: "Paquete (OOC-172)" });
  await tx.insert(planPrices).values({ id: PLAN_PRICE, planId: PLAN, amountCents: 15000 });
  const [student] = await tx
    .insert(students)
    .values({
      firstName: "Alumno",
      lastName: "Agenda",
      nationalIdType: "DNI",
      nationalId: "S1720001",
      email: "s172.agenda@gmail.com",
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
    seatStatus: "confirmed",
  });
}

describe("the supervisor's day (OOC-172)", () => {
  it("reads an assigned run with Lima days, students and links", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await seat(tx);
      await tx
        .update(classGroupModules)
        .set({
          moduleEndsOn: "2026-12-20",
          classroomLinks: { "2": "https://classroom.google.com/c/m2" },
          meetUrl: "https://meet.google.com/abc-defg-hij",
        })
        .where(eq(classGroupModules.id, RUN));
      const repo = new DrizzleSupervisionRepository(tx);

      const mine = await repo.agendaRuns(MARIA);
      expect(mine).toHaveLength(1);
      expect(mine[0]).toMatchObject({
        classGroupModuleId: RUN,
        classGroupCode: "A-16801",
        teacherId: ANA,
        teacherName: "Ana Docente",
        module: 2,
        classGroupStatus: "in_progress",
        startsOn: "2026-12-01",
        endsOn: "2026-12-31",
        moduleEndsOn: "2026-12-20",
        studentCount: 1,
        classroomLinks: [{ module: 2, url: "https://classroom.google.com/c/m2" }],
        meetUrl: "https://meet.google.com/abc-defg-hij",
        supervisorUserId: MARIA,
        supervisorName: "María Supervisora",
      });
      const everyone = await repo.agendaRuns(null);
      expect(everyone.map((run) => run.supervisorUserId).sort()).toEqual([LUCIA, MARIA].sort());

      await tx.update(classGroups).set({ status: "closed" }).where(eq(classGroups.id, GROUP));
      expect(await repo.agendaRuns(MARIA)).toEqual([]);
    });
  });

  it("lists the live supervisions of a day", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      const { id } = await recorded(repo, MARIA);
      expect(await repo.supervisionsOn("2026-11-30", MARIA)).toEqual([
        { id, supervisorUserId: MARIA, classGroupModuleId: RUN },
      ]);
      expect(await repo.supervisionsOn("2026-11-30", LUCIA)).toEqual([]);
      expect(await repo.supervisionsOn("2026-11-29", null)).toEqual([]);
    });
  });

  it("retires a supervision, audits it, and lets the same run and day be recorded again", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      const { id } = await recorded(repo, MARIA);
      await repo.retire({ id, actorId: MARIA });
      expect(await repo.findById(id)).toBeNull();
      expect(await repo.supervisionsOn("2026-11-30", MARIA)).toEqual([]);
      const [entry] = await tx.select().from(auditLog).where(eq(auditLog.action, "supervision.retired"));
      expect(entry).toMatchObject({ actorId: MARIA, targetId: id, metadata: { supervisionId: id } });
      await expect(recorded(repo, MARIA)).resolves.toMatchObject({ id: expect.any(String) });
    });
  });

  it("filters the list by month and teacher", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRepository(tx);
      await recorded(repo, MARIA, { sessionDate: "2026-11-30" });
      await recorded(repo, MARIA, { sessionDate: "2026-12-01" });
      const page = { supervisorUserId: MARIA, page: 1, pageSize: 50 };
      expect((await repo.list({ ...page, month: "2026-11" })).total).toBe(1);
      expect((await repo.list({ ...page, month: "2026-12" })).items.map((r) => r.sessionDate)).toEqual(["2026-12-01"]);
      expect((await repo.list({ ...page, teacherId: ANA })).total).toBe(2);
      expect((await repo.list({ ...page, teacherId: BETO })).total).toBe(0);
    });
  });

  it("keeps the default blocks and audits a change", async () => {
    await inRolledBackTransaction(async (tx) => {
      const repo = new DrizzleSupervisionRepository(tx);
      expect(await repo.blocks()).toEqual(["07:00", "09:30", "11:00", "16:30", "17:45", "19:00", "20:10", "21:20", "22:30"]);
      await tx.execute(
        sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt")
            values ('ooc172-coord', 'Coord', 'ooc172.coord@test.local', true, 'admin', now(), now())`,
      );
      await repo.setBlocks({ actorId: "ooc172-coord", blocks: ["08:00", "18:00"] });
      expect(await repo.blocks()).toEqual(["08:00", "18:00"]);
      const [entry] = await tx.select().from(auditLog).where(eq(auditLog.action, "supervision.settings_updated"));
      expect(entry).toMatchObject({ actorId: "ooc172-coord", metadata: { fields: ["blocks"] } });
    });
  });

  it("offers active teachers of the board only", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await tx.update(teachers).set({ status: "inactive" }).where(eq(teachers.id, BETO));
      const ids = (await new DrizzleSupervisionRepository(tx).teachers()).map((t) => t.id);
      expect(ids).toContain(ANA);
      expect(ids).not.toContain(BETO);
    });
  });
});
