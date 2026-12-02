import * as schema from "@ooc/db";
import {
  academicPeriods,
  auditLog,
  classGroupModules,
  classGroups,
  courses,
  platformSettings,
  supervisionForms,
  supervisionMonthAnalyses,
  supervisionScores,
  supervisions,
  teachers,
} from "@ooc/db";
import { computeMetricsMonth } from "@ooc/domain";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { DrizzleSupervisionMetricsRepository } from "./DrizzleSupervisionMetricsRepository.js";

/**
 * The supervision metrics (OOC-175) against a real, migrated Postgres: only
 * live supervisions of non-demo teachers whose class day falls in the month,
 * each with its own form version and ratings; the trend's window; a
 * supervisor's list scoped to that supervisor; the month's analysis upserted
 * in place; and the institutional percentage — each write with its audit
 * entry. Every test runs inside a transaction that is always rolled back.
 */

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required: this suite exercises the supervision metrics against a real, migrated Postgres.");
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

const MARIA = "ooc175-maria";
const ROSA = "ooc175-rosa";
const PERIOD = "018f2b5c-1750-7000-8000-000000000001";
const COURSE = "018f2b5c-1750-7000-8000-000000000002";
const GROUP = "018f2b5c-1750-7000-8000-000000000003";
const RUN = "018f2b5c-1750-7000-8000-000000000004";
const ANA = "018f2b5c-1750-7000-8000-000000000005";
const BETO = "018f2b5c-1750-7000-8000-000000000006";
const DEMO = "018f2b5c-1750-7000-8000-000000000007";
const MONTH = "2026-11";

const KEYS = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "D1", "D2", "D3", "D4", "E1", "E2", "E3", "E4"];

const teacher = (id: string, firstName: string, nationalId: string, isDemo = false) => ({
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
  isDemo,
});

async function seed(tx: Db) {
  await tx.execute(
    sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt")
        values (${MARIA}, 'María Supervisora', 'ooc175.maria@test.local', true, 'academic_supervisor', now(), now()),
               (${ROSA}, 'Rosa Supervisora', 'ooc175.rosa@test.local', true, 'academic_supervisor', now(), now())`,
  );
  await tx.insert(academicPeriods).values({
    id: PERIOD,
    name: "Noviembre (OOC-175)",
    startsOn: new Date("2026-10-01T05:00:00.000Z"),
    endsOn: new Date("2026-12-31T05:00:00.000Z"),
  });
  await tx.insert(courses).values({ id: COURSE, name: "Inglés (OOC-175)", language: "Inglés", minAge: 12 });
  await tx
    .insert(teachers)
    .values([teacher(ANA, "Ana", "91750001"), teacher(BETO, "Beto", "91750002"), teacher(DEMO, "Demo", "91750003", true)]);
  await tx.insert(classGroups).values({
    id: GROUP,
    courseId: COURSE,
    academicPeriodId: PERIOD,
    schedule: "",
    code: "A-17501",
    startsOn: new Date("2026-10-01T05:00:00.000Z"),
    endsOn: new Date("2026-12-31T05:00:00.000Z"),
    capacity: 30,
    seatsTaken: 0,
    status: "in_progress",
  });
  await tx.insert(classGroupModules).values({
    id: RUN,
    classGroupId: GROUP,
    module: 1,
    teacherId: ANA,
    slots: [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }],
  });
}

async function formId(tx: Db, version = "2027"): Promise<string> {
  const [row] = await tx.select({ id: supervisionForms.id }).from(supervisionForms).where(eq(supervisionForms.version, version));
  return row!.id;
}

let day = 0;
async function supervise(
  tx: Db,
  input: {
    teacherId: string;
    sessionDate: string;
    supervisorUserId?: string;
    scores?: Record<string, number>;
    form?: string;
    deletedAt?: Date;
    positiveNotes?: string;
    module?: number | null;
    fullCourse?: boolean;
  },
): Promise<string> {
  // A distinct run-day per row keeps the one-per-supervisor-run-day index out of the way.
  day += 1;
  const [row] = await tx
    .insert(supervisions)
    .values({
      formId: input.form ?? (await formId(tx)),
      supervisorUserId: input.supervisorUserId ?? MARIA,
      classGroupModuleId: RUN,
      teacherId: input.teacherId,
      module: input.module === undefined ? 1 : input.module,
      fullCourse: input.fullCourse ?? false,
      slots: [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }],
      sessionDate: input.sessionDate,
      sessionNumber: day,
      studentsConnected: 10,
      classroomCount: 1,
      deviceIssues: ["none"],
      arrival: "on_time",
      requiresFollowUp: false,
      positiveNotes: input.positiveNotes ?? null,
      ...(input.deletedAt ? { deletedAt: input.deletedAt } : {}),
    })
    .returning({ id: supervisions.id });
  const scores = input.scores ?? Object.fromEntries(KEYS.map((key) => [key, 4]));
  await tx.insert(supervisionScores).values(
    Object.entries(scores).map(([criterionKey, score]) => ({ supervisionId: row!.id, criterionKey, score })),
  );
  return row!.id;
}

describe("DrizzleSupervisionMetricsRepository", () => {
  it("reads the month's live supervisions of non-demo teachers, each with its form version, ratings and names", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await tx.insert(supervisionForms).values({
        version: "OOC-175-test",
        criteria: [{ key: "A", label: "Dominio (nuevo)", criteria: [{ key: "A1", label: "Domina el tema (nuevo)" }] }],
      });
      const newer = await formId(tx, "OOC-175-test");

      const first = await supervise(tx, { teacherId: ANA, sessionDate: "2026-11-01", positiveNotes: "Muy buena clase." });
      const last = await supervise(tx, { teacherId: BETO, sessionDate: "2026-11-30", form: newer, scores: { A1: 2 }, supervisorUserId: ROSA });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-10-31" });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-12-01" });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-11-10", deletedAt: new Date() });
      await supervise(tx, { teacherId: DEMO, sessionDate: "2026-11-12" });

      const repo = new DrizzleSupervisionMetricsRepository(tx);
      const month = await repo.monthSupervisions(MONTH);

      expect(month.map((s) => s.id)).toEqual([first, last]);
      expect(month[0]).toMatchObject({
        teacherId: ANA,
        teacherName: "Ana Docente",
        supervisorUserId: MARIA,
        supervisorName: "María Supervisora",
        module: 1,
        fullCourse: false,
        sessionDate: "2026-11-01",
        positiveNotes: "Muy buena clase.",
        improvementNotes: null,
      });
      expect(Object.keys(month[0]!.scores).sort()).toEqual([...KEYS].sort());
      expect(month[0]!.formGroups.flatMap((g) => g.criteria.map((c) => c.key))).toEqual(KEYS);
      expect(month[1]).toMatchObject({ supervisorName: "Rosa Supervisora", scores: { A1: 2 } });
      expect(month[1]!.formCreatedAt.getTime()).toBeGreaterThanOrEqual(month[0]!.formCreatedAt.getTime());

      // The newest version gives the A group's label; the rest of the 2027 criteria follow.
      const { groups, totals } = computeMetricsMonth(month, await repo.rules());
      expect(totals).toEqual({ supervisions: 2, teachers: 2, scoreSum: 15 * 4 + 2, scoreCount: 16 });
      expect(groups[0]).toMatchObject({ key: "A", label: "Dominio (nuevo)" });
      expect(groups[0]!.criteria[0]).toEqual({ key: "A1", label: "Domina el tema (nuevo)", scoreSum: 6, scoreCount: 2 });

      expect(await repo.monthSupervisions("2026-09")).toEqual([]);
    });
  });

  it("reads the trend's window across months, optionally of one supervisor, live and non-demo only", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await supervise(tx, { teacherId: ANA, sessionDate: "2025-12-01" });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-11-30", supervisorUserId: ROSA, positiveNotes: "Buen ritmo." });
      await supervise(tx, { teacherId: ANA, sessionDate: "2025-11-30" });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-12-01" });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-06-01", deletedAt: new Date() });
      await supervise(tx, { teacherId: DEMO, sessionDate: "2026-06-02" });

      const repo = new DrizzleSupervisionMetricsRepository(tx);
      const all = await repo.activity({ fromMonth: "2025-12", toMonth: MONTH });
      expect(all.map((a) => [a.supervisorUserId, a.supervisorName, a.sessionDate, a.positiveNotes])).toEqual([
        [MARIA, "María Supervisora", "2025-12-01", null],
        [ROSA, "Rosa Supervisora", "2026-11-30", "Buen ritmo."],
      ]);
      const rosa = await repo.activity({ fromMonth: "2025-12", toMonth: MONTH, supervisorUserId: ROSA });
      expect(rosa.map((a) => a.supervisorUserId)).toEqual([ROSA]);
    });
  });

  it("lists only the named supervisor's supervisions of the month, by class day, with the frozen schedule", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const late = await supervise(tx, { teacherId: BETO, sessionDate: "2026-11-20", module: null, fullCourse: true });
      const early = await supervise(tx, { teacherId: ANA, sessionDate: "2026-11-03", positiveNotes: "Clase dinámica." });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-11-05", supervisorUserId: ROSA });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-11-06", deletedAt: new Date() });
      await supervise(tx, { teacherId: DEMO, sessionDate: "2026-11-07" });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-12-01" });

      const repo = new DrizzleSupervisionMetricsRepository(tx);
      const lines = await repo.supervisorLines({ month: MONTH, supervisorUserId: MARIA });
      expect(lines.map((l) => l.id)).toEqual([early, late]);
      expect(lines[0]).toEqual({
        id: early,
        sessionDate: "2026-11-03",
        teacherName: "Ana Docente",
        module: 1,
        fullCourse: false,
        slots: [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }],
        positiveNotes: "Clase dinámica.",
        improvementNotes: null,
      });
      expect(lines[1]).toMatchObject({ module: null, fullCourse: true, teacherName: "Beto Docente" });
      expect((await repo.supervisorLines({ month: MONTH, supervisorUserId: ROSA })).map((l) => l.sessionDate)).toEqual(["2026-11-05"]);
      expect(await repo.supervisorLines({ month: MONTH, supervisorUserId: "nobody" })).toEqual([]);
    });
  });

  it("upserts the month's analysis in place with the audit entry of the changed fields, never the text", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionMetricsRepository(tx);
      const empty = { mainMessage: null, conclusions: null, problems: null, actions: null, decisions: null };
      expect(await repo.analysis(MONTH)).toBeNull();

      await repo.saveAnalysis({ actorId: MARIA, month: MONTH, fields: { ...empty, mainMessage: "Mes estable." }, changed: ["mainMessage"] });
      await repo.saveAnalysis({
        actorId: ROSA,
        month: MONTH,
        fields: { ...empty, mainMessage: "Mes estable.", decisions: "Capacitar en Classroom." },
        changed: ["decisions"],
      });

      expect(await repo.analysis(MONTH)).toMatchObject({
        month: MONTH,
        ...empty,
        mainMessage: "Mes estable.",
        decisions: "Capacitar en Classroom.",
        updatedByName: "Rosa Supervisora",
      });
      expect(await tx.select().from(supervisionMonthAnalyses).where(eq(supervisionMonthAnalyses.month, MONTH))).toHaveLength(1);
      expect(await repo.analysis("2026-10")).toBeNull();

      const entries = await tx
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "supervision.month_analysis_updated"))
        .orderBy(auditLog.createdAt, auditLog.id);
      expect(entries.map((e) => [e.actorId, e.metadata])).toEqual([
        [MARIA, { month: MONTH, fields: ["mainMessage"] }],
        [ROSA, { month: MONTH, fields: ["decisions"] }],
      ]);
      expect(JSON.stringify(entries.map((e) => e.metadata))).not.toMatch(/estable|Capacitar/);
    });
  });

  it("refuses a malformed month or an empty text at the database", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      for (const values of [
        { month: "2026-13", updatedByUserId: MARIA },
        { month: MONTH, mainMessage: "", updatedByUserId: MARIA },
        { month: MONTH, problems: "x".repeat(5001), updatedByUserId: MARIA },
      ]) {
        await expect(
          tx.transaction(async (inner) => {
            await inner.insert(supervisionMonthAnalyses).values(values);
          }),
        ).rejects.toThrow();
      }
    });
  });

  it("reads the rules and changes the institutional percentage with its audit entry", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionMetricsRepository(tx);
      expect(await repo.rules()).toEqual({ scoreThreshold: 3, institutionalPercent: 10 });

      await repo.updateInstitutionalPercent({ actorId: MARIA, institutionalPercent: 25 });
      expect((await repo.rules()).institutionalPercent).toBe(25);
      const [entry] = await tx.select().from(auditLog).where(eq(auditLog.action, "supervision.metrics_settings_updated"));
      expect(entry).toMatchObject({ actorId: MARIA, targetId: "supervision_metrics_settings", metadata: { fields: ["institutionalPercent"] } });

      for (const value of [0, 101]) {
        await expect(
          tx.transaction(async (inner) => {
            await inner.update(platformSettings).set({ supervisionInstitutionalPercent: value });
          }),
        ).rejects.toThrow();
      }
    });
  });
});
