import * as schema from "@ooc/db";
import {
  academicPeriods,
  auditLog,
  classGroupModules,
  classGroups,
  courses,
  supervisionForms,
  supervisionIncidentTypes,
  supervisionIncidents,
  supervisionScores,
  supervisions,
  teachers,
} from "@ooc/db";
import { DEFAULT_RISK_RULES, SupervisionRiskMonthClosedError, computeRiskMonth, type RiskRules } from "@ooc/domain";
import { drizzle } from "drizzle-orm/node-postgres";
import { asc, eq, sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { DrizzleSupervisionRiskRepository } from "./DrizzleSupervisionRiskRepository.js";

/**
 * The risk pyramid (OOC-214) against a real, migrated Postgres: the month's
 * live inputs (demo and retired rows out, each supervision with its own form
 * version), the latest adjustment per teacher, closing a month and freezing
 * its rules, the refusals after the close, the records after the close, and
 * the rules' audit entry. Every test runs inside a transaction that is always
 * rolled back.
 */

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required: this suite exercises the risk pyramid against a real, migrated Postgres.");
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

const MARIA = "ooc214-maria";
const PERIOD = "018f2b5c-2140-7000-8000-000000000001";
const COURSE = "018f2b5c-2140-7000-8000-000000000002";
const GROUP = "018f2b5c-2140-7000-8000-000000000003";
const RUN = "018f2b5c-2140-7000-8000-000000000004";
const ANA = "018f2b5c-2140-7000-8000-000000000005";
const BETO = "018f2b5c-2140-7000-8000-000000000006";
const DEMO = "018f2b5c-2140-7000-8000-000000000007";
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
        values (${MARIA}, 'María Supervisora', 'ooc214.maria@test.local', true, 'academic_supervisor', now(), now())`,
  );
  await tx.insert(academicPeriods).values({
    id: PERIOD,
    name: "Noviembre (OOC-214)",
    startsOn: new Date("2026-10-01T05:00:00.000Z"),
    endsOn: new Date("2026-12-31T05:00:00.000Z"),
  });
  await tx.insert(courses).values({
    id: COURSE,
    name: "Inglés (OOC-214)",
    language: "Inglés",
    minAge: 12,
  });
  await tx
    .insert(teachers)
    .values([teacher(ANA, "Ana", "92140001"), teacher(BETO, "Beto", "92140002"), teacher(DEMO, "Demo", "92140003", true)]);
  await tx.insert(classGroups).values({
    id: GROUP,
    courseId: COURSE,
    academicPeriodId: PERIOD,
    schedule: "",
    code: "A-21401",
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

async function supervise(
  tx: Db,
  input: {
    teacherId: string;
    sessionDate: string;
    scores?: Record<string, number>;
    form?: string;
    deletedAt?: Date;
    createdAt?: Date;
    arrival?: string;
    requiresFollowUp?: boolean;
  },
): Promise<string> {
  const [row] = await tx
    .insert(supervisions)
    .values({
      formId: input.form ?? (await formId(tx)),
      supervisorUserId: MARIA,
      classGroupModuleId: RUN,
      teacherId: input.teacherId,
      module: 1,
      sessionDate: input.sessionDate,
      sessionNumber: 1,
      studentsConnected: 10,
      classroomCount: 1,
      deviceIssues: ["none"],
      arrival: input.arrival ?? "on_time",
      requiresFollowUp: input.requiresFollowUp ?? false,
      ...(input.deletedAt ? { deletedAt: input.deletedAt } : {}),
      ...(input.createdAt ? { createdAt: input.createdAt, updatedAt: input.createdAt } : {}),
    })
    .returning({ id: supervisions.id });
  const scores = input.scores ?? Object.fromEntries(KEYS.map((key) => [key, 4]));
  await tx.insert(supervisionScores).values(
    Object.entries(scores).map(([criterionKey, score]) => ({
      supervisionId: row!.id,
      criterionKey,
      score,
    })),
  );
  return row!.id;
}

async function incident(
  tx: Db,
  input: {
    teacherId: string;
    incidentDate: string;
    points: number;
    grave: boolean;
    deletedAt?: Date;
    createdAt?: Date;
  },
): Promise<string> {
  const [type] = await tx.select({ id: supervisionIncidentTypes.id }).from(supervisionIncidentTypes).limit(1);
  const [row] = await tx
    .insert(supervisionIncidents)
    .values({
      recordedByUserId: MARIA,
      teacherId: input.teacherId,
      incidentDate: input.incidentDate,
      typeId: type!.id,
      points: input.points,
      grave: input.grave,
      description: "No respondió.",
      ...(input.deletedAt ? { deletedAt: input.deletedAt } : {}),
      ...(input.createdAt ? { createdAt: input.createdAt, updatedAt: input.createdAt } : {}),
    })
    .returning({ id: supervisionIncidents.id });
  return row!.id;
}

describe("DrizzleSupervisionRiskRepository", () => {
  it("reads the month's live inputs: dates in the month, demo and retired out, each supervision with its own form", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await tx.insert(supervisionForms).values({
        version: "OOC-214-test",
        criteria: [
          {
            key: "E",
            label: "Comportamiento",
            criteria: [{ key: "E3", label: "Trato respetuoso (nuevo)" }],
          },
          {
            key: "A",
            label: "Dominio",
            criteria: [{ key: "A1", label: "Domina el tema (nuevo)" }],
          },
        ],
      });
      const newer = await formId(tx, "OOC-214-test");

      await supervise(tx, {
        teacherId: ANA,
        sessionDate: "2026-11-05",
        scores: { A1: 2, E3: 5 },
      });
      await supervise(tx, {
        teacherId: ANA,
        sessionDate: "2026-11-30",
        form: newer,
        scores: { A1: 5, E3: 1 },
      });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-10-31" });
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-12-01" });
      await supervise(tx, {
        teacherId: ANA,
        sessionDate: "2026-11-10",
        deletedAt: new Date(),
      });
      await supervise(tx, { teacherId: DEMO, sessionDate: "2026-11-12" });
      await incident(tx, {
        teacherId: BETO,
        incidentDate: "2026-11-15",
        points: 3,
        grave: true,
      });
      await incident(tx, {
        teacherId: BETO,
        incidentDate: "2026-11-16",
        points: 5,
        grave: false,
        deletedAt: new Date(),
      });
      await incident(tx, {
        teacherId: BETO,
        incidentDate: "2026-12-01",
        points: 7,
        grave: false,
      });
      await incident(tx, {
        teacherId: DEMO,
        incidentDate: "2026-11-17",
        points: 2,
        grave: false,
      });

      const repo = new DrizzleSupervisionRiskRepository(tx);
      const snapshot = await repo.snapshot(MONTH);

      expect(snapshot.teachers).toEqual([
        { teacherId: ANA, teacherName: "Ana Docente" },
        { teacherId: BETO, teacherName: "Beto Docente" },
      ]);
      const bySession = [...snapshot.supervisions].sort((x, y) => x.sessionDate.localeCompare(y.sessionDate));
      expect(bySession.map((s) => [s.teacherId, s.sessionDate, s.scores])).toEqual([
        [ANA, "2026-11-05", { A1: 2, E3: 5 }],
        [ANA, "2026-11-30", { A1: 5, E3: 1 }],
      ]);
      expect(bySession[0]!.criteria.map((c) => c.key)).toEqual(KEYS);
      expect(bySession[0]!.criteria[0]).toEqual({
        key: "A1",
        label: "Domina el tema",
      });
      expect(bySession[1]!.criteria).toEqual([
        { key: "E3", label: "Trato respetuoso (nuevo)" },
        { key: "A1", label: "Domina el tema (nuevo)" },
      ]);
      expect(bySession[0]).toMatchObject({
        arrival: "on_time",
        requiresFollowUp: false,
      });
      expect(bySession[0]!.createdAt).toBeInstanceOf(Date);
      expect(snapshot.incidents).toEqual([{ teacherId: BETO, points: 3, grave: true }]);
      expect(snapshot.adjustments).toEqual([]);
      expect(snapshot.rules).toEqual(DEFAULT_RISK_RULES);

      expect(await repo.currentCriteria()).toEqual([
        { key: "E3", label: "Trato respetuoso (nuevo)" },
        { key: "A1", label: "Domina el tema (nuevo)" },
      ]);
    });
  });

  it("lists a teacher's incidents of the month, newest day first: only that teacher, that month, live", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const [type] = await tx.select({ name: supervisionIncidentTypes.name }).from(supervisionIncidentTypes).limit(1);
      await incident(tx, { teacherId: BETO, incidentDate: "2026-11-03", points: 3, grave: false });
      await incident(tx, { teacherId: BETO, incidentDate: "2026-11-30", points: 0, grave: true });
      await incident(tx, { teacherId: BETO, incidentDate: "2026-11-10", points: 5, grave: false, deletedAt: new Date() });
      await incident(tx, { teacherId: BETO, incidentDate: "2026-10-31", points: 4, grave: false });
      await incident(tx, { teacherId: BETO, incidentDate: "2026-12-01", points: 4, grave: false });
      await incident(tx, { teacherId: ANA, incidentDate: "2026-11-15", points: 2, grave: false });

      const repo = new DrizzleSupervisionRiskRepository(tx);
      expect(await repo.monthIncidents(MONTH, BETO)).toEqual([
        { incidentDate: "2026-11-30", typeName: type!.name, points: 0, grave: true },
        { incidentDate: "2026-11-03", typeName: type!.name, points: 3, grave: false },
      ]);
      expect(await repo.monthIncidents("2026-09", BETO)).toEqual([]);
    });
  });

  it("hands over only the newest adjustment per teacher, and the history newest first", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await supervise(tx, { teacherId: ANA, sessionDate: "2026-11-05" });
      const repo = new DrizzleSupervisionRiskRepository(tx);
      await repo.adjust({
        actorId: MARIA,
        month: MONTH,
        teacherId: ANA,
        level: "low",
        reason: "Primero",
      });
      await repo.adjust({
        actorId: MARIA,
        month: MONTH,
        teacherId: ANA,
        level: "medium",
        reason: "Segundo",
      });
      await repo.adjust({
        actorId: MARIA,
        month: MONTH,
        teacherId: BETO,
        level: null,
        reason: "Sin ajuste",
      });
      await repo.adjust({
        actorId: MARIA,
        month: "2026-10",
        teacherId: ANA,
        level: "high",
        reason: "Otro mes",
      });

      const { adjustments } = await repo.snapshot(MONTH);
      const sorted = [...adjustments].sort((x, y) => x.teacherId.localeCompare(y.teacherId));
      expect(sorted).toMatchObject([
        {
          teacherId: ANA,
          level: "medium",
          reason: "Segundo",
          createdByName: "María Supervisora",
        },
        { teacherId: BETO, level: null, reason: "Sin ajuste" },
      ]);

      const history = await repo.adjustmentHistory(MONTH, ANA);
      expect(history.map((a) => [a.level, a.reason])).toEqual([
        ["medium", "Segundo"],
        ["low", "Primero"],
      ]);

      const entries = await tx.select().from(auditLog).where(eq(auditLog.action, "supervision.risk_adjusted"));
      expect(entries).toHaveLength(4);
      expect(entries[0]!.metadata).toEqual({ month: MONTH, teacherId: ANA });
      expect(JSON.stringify(entries.map((e) => e.metadata))).not.toMatch(/Primero|medium|low/);
    });
  });

  it("closes a month with today's rules and the adjustment in force, then refuses a second close and an adjustment", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await supervise(tx, {
        teacherId: ANA,
        sessionDate: "2026-11-05",
        scores: { A1: 1, A2: 2, E3: 5 },
        arrival: "late_major",
      });
      await incident(tx, {
        teacherId: BETO,
        incidentDate: "2026-11-15",
        points: 3,
        grave: false,
      });
      const repo = new DrizzleSupervisionRiskRepository(tx);
      await repo.adjust({
        actorId: MARIA,
        month: MONTH,
        teacherId: BETO,
        level: "high",
        reason: "Reincidente",
      });

      let computed: ReturnType<typeof computeRiskMonth> = [];
      const result = await repo.close({
        actorId: MARIA,
        month: MONTH,
        compute: (snapshot) => {
          computed = computeRiskMonth(snapshot);
          return computed;
        },
      });
      expect(result).toEqual({ teachers: 2 });

      const closed = await repo.closedMonth(MONTH);
      expect(closed).toMatchObject({
        month: MONTH,
        closedByName: "María Supervisora",
        rules: DEFAULT_RISK_RULES,
      });
      expect(closed!.closedAt).toBeInstanceOf(Date);
      expect(closed!.rows).toEqual(computed);
      expect(closed!.rows.find((r) => r.teacherId === BETO)).toMatchObject({
        teacherName: "Beto Docente",
        adjustedLevel: "high",
        adjustmentReason: "Reincidente",
        finalLevel: "high",
      });
      expect(closed!.rows.find((r) => r.teacherId === ANA)!.topFailures).toEqual([
        { kind: "criterion", key: "A1", label: "Domina el tema", count: 1 },
        {
          kind: "criterion",
          key: "A2",
          label: "Contenido adecuado al nivel",
          count: 1,
        },
        { kind: "late", count: 1 },
      ]);

      const [entry] = await tx.select().from(auditLog).where(eq(auditLog.action, "supervision.risk_month_closed"));
      expect(entry).toMatchObject({
        actorId: MARIA,
        metadata: { month: MONTH, teachers: 2 },
      });

      await expect(repo.close({ actorId: MARIA, month: MONTH, compute: computeRiskMonth })).rejects.toBeInstanceOf(
        SupervisionRiskMonthClosedError,
      );
      await expect(
        repo.adjust({
          actorId: MARIA,
          month: MONTH,
          teacherId: ANA,
          level: "low",
          reason: "Tarde",
        }),
      ).rejects.toBeInstanceOf(SupervisionRiskMonthClosedError);

      const changed: RiskRules = { ...DEFAULT_RISK_RULES, highPoints: 40 };
      await repo.updateRules({
        actorId: MARIA,
        rules: changed,
        changed: ["highPoints"],
      });
      expect((await repo.closedMonth(MONTH))!.rules).toEqual(DEFAULT_RISK_RULES);
    });
  });

  it("closes an empty month with no teachers, and an unclosed month reads null", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRiskRepository(tx);
      expect(await repo.closedMonth("2026-09")).toBeNull();
      expect(
        await repo.close({
          actorId: MARIA,
          month: "2026-09",
          compute: computeRiskMonth,
        }),
      ).toEqual({ teachers: 0 });
      expect(await repo.closedMonth("2026-09")).toMatchObject({
        month: "2026-09",
        rows: [],
      });
    });
  });

  it("counts the records changed after the close, not the ones before", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRiskRepository(tx);
      const before = new Date("2026-11-20T12:00:00.000Z");
      await supervise(tx, {
        teacherId: ANA,
        sessionDate: "2026-11-05",
        createdAt: before,
      });
      const retired = await incident(tx, {
        teacherId: BETO,
        incidentDate: "2026-11-15",
        points: 3,
        grave: false,
        createdAt: before,
      });
      await incident(tx, {
        teacherId: BETO,
        incidentDate: "2026-11-16",
        points: 1,
        grave: false,
        createdAt: before,
      });
      await repo.close({
        actorId: MARIA,
        month: MONTH,
        compute: computeRiskMonth,
      });
      const { closedAt } = (await repo.closedMonth(MONTH))!;

      expect(await repo.lateRecords(MONTH, closedAt)).toBe(0);

      const after = new Date(closedAt.getTime() + 60_000);
      await supervise(tx, {
        teacherId: ANA,
        sessionDate: "2026-11-25",
        createdAt: after,
      });
      await supervise(tx, {
        teacherId: ANA,
        sessionDate: "2026-12-02",
        createdAt: after,
      });
      await supervise(tx, {
        teacherId: DEMO,
        sessionDate: "2026-11-26",
        createdAt: after,
      });
      await tx
        .update(supervisionIncidents)
        .set({ deletedAt: after, updatedAt: after })
        .where(eq(supervisionIncidents.id, retired));

      expect(await repo.lateRecords(MONTH, closedAt)).toBe(2);
    });
  });

  it("writes the rules, reads them back and audits the field names", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionRiskRepository(tx);
      const rules: RiskRules = {
        ...DEFAULT_RISK_RULES,
        scoreThreshold: 2,
        respectCriterionKey: "E4",
        lowerIfImproved: false,
      };
      await repo.updateRules({
        actorId: MARIA,
        rules,
        changed: ["scoreThreshold", "respectCriterionKey", "lowerIfImproved"],
      });
      expect(await repo.rules()).toEqual(rules);
      const entries = await tx
        .select()
        .from(auditLog)
        .where(eq(auditLog.action, "supervision.risk_rules_updated"))
        .orderBy(asc(auditLog.createdAt));
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        actorId: MARIA,
        metadata: {
          fields: ["scoreThreshold", "respectCriterionKey", "lowerIfImproved"],
        },
      });
    });
  });
});
