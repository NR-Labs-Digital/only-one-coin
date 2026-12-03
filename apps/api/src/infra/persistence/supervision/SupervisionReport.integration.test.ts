import * as schema from "@ooc/db";
import {
  academicPeriods,
  auditLog,
  classGroupModules,
  classGroups,
  courses,
  outbox,
  supervisionAssignments,
  supervisionReportSends,
  supervisionReports,
  supervisions,
  teachers,
} from "@ooc/db";
import { RetireReportTopicUseCase, SupervisionReportTopicLastError, languageKey, type SupervisionFields, type SupervisionReportData } from "@ooc/domain";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, inArray, sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { DrizzleSupervisionReportRepository } from "./DrizzleSupervisionReportRepository.js";
import { DrizzleSupervisionRepository } from "./DrizzleSupervisionRepository.js";

/**
 * Teacher reports (OOC-174) against a real, migrated Postgres: the month's
 * supervisions, the seeded topics, versions and their audit entries — never
 * the feedback text. Every test runs inside a transaction that is rolled back.
 */

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required: this suite exercises supervision reports against a real, migrated Postgres.");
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

const MARIA = "ooc174-maria";
const PERIOD = "018f2b5c-1740-7000-8000-000000000001";
const COURSE = "018f2b5c-1740-7000-8000-000000000002";
const GROUP = "018f2b5c-1740-7000-8000-000000000003";
const RUN = "018f2b5c-1740-7000-8000-000000000004";
const ANA = "018f2b5c-1740-7000-8000-000000000005";
const SECRET = "Texto secreto de la supervisora";

const KEYS = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "D1", "D2", "D3", "D4", "E1", "E2", "E3", "E4"];

async function seed(tx: Db) {
  await tx.execute(
    sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt")
        values (${MARIA}, 'María Coordinadora', 'ooc174.maria@test.local', true, 'academic_supervisor', now(), now())`,
  );
  await tx.insert(academicPeriods).values({
    id: PERIOD,
    name: "Noviembre (OOC-174)",
    startsOn: new Date("2026-11-01T05:00:00.000Z"),
    endsOn: new Date("2026-11-30T05:00:00.000Z"),
  });
  await tx.insert(courses).values({ id: COURSE, name: "Inglés (OOC-174)", language: "Inglés", minAge: 12 });
  await tx.insert(teachers).values({
    id: ANA,
    firstName: "Ana",
    lastName: "Docente",
    email: "91740001@test.local",
    nationalIdType: "DNI",
    nationalId: "91740001",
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
    code: "A-17401",
    startsOn: new Date("2026-11-01T05:00:00.000Z"),
    endsOn: new Date("2026-11-30T05:00:00.000Z"),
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
  await tx.insert(supervisionAssignments).values({ supervisorUserId: MARIA, classGroupModuleId: RUN, assignedByUserId: MARIA });
}

function fields(sessionDate: string): SupervisionFields {
  return {
    sessionDate,
    sessionNumber: 3,
    studentsConnected: 18,
    classroomCount: 2,
    deviceIssues: ["none"],
    arrival: "on_time",
    requiresFollowUp: false,
    positiveNotes: `- Voz: ${SECRET}`,
    improvementNotes: null,
    scores: Object.fromEntries(KEYS.map((key) => [key, 4])),
  };
}

async function record(tx: Db, sessionDate: string): Promise<string> {
  const repo = new DrizzleSupervisionRepository(tx);
  const form = (await repo.currentForm())!;
  const run = (await repo.supervisableRun(RUN, MARIA))!;
  return (await repo.create({ form, run, supervisorUserId: MARIA, fields: fields(sessionDate) })).id;
}

const data = (month: string): SupervisionReportData => ({
  teacherName: "Ana Docente",
  teacherFirstName: "Ana",
  month,
  modules: ["Inglés · Módulo 2"],
  cards: [],
  summary: { strengths: [], workOn: [] },
});

async function auditOf(tx: Db, action: string) {
  return tx.select().from(auditLog).where(eq(auditLog.action, action));
}

describe("DrizzleSupervisionReportRepository", () => {
  it("reads the month's live supervisions, not other months nor retired ones", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const inMonth = await record(tx, "2026-11-09");
      const retired = await record(tx, "2026-11-16");
      await record(tx, "2026-10-26");
      await tx.update(supervisions).set({ deletedAt: new Date() }).where(eq(supervisions.id, retired));
      const repo = new DrizzleSupervisionReportRepository(tx);
      const rows = await repo.monthSupervisions("2026-11");
      expect(rows.map((r) => r.id)).toEqual([inMonth]);
      expect(rows[0]).toMatchObject({ teacherId: ANA, module: 2, courseName: "Inglés (OOC-174)" });
      expect(await repo.teachers([ANA])).toEqual([{ teacherId: ANA, teacherName: "Ana Docente", teacherFirstName: "Ana" }]);
    });
  });

  it("inserts version 1 once, then the next versions, with audit entries without text", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionReportRepository(tx);
      const reports = [{ teacherId: ANA, data: { ...data("2026-11"), teacherName: SECRET }, inputKey: "k1" }];
      expect(await repo.insertFirstVersions({ actorId: MARIA, month: "2026-11", reports })).toBe(1);
      expect(await repo.insertFirstVersions({ actorId: MARIA, month: "2026-11", reports })).toBe(0);
      const v2 = await repo.insertNextVersion({ actorId: MARIA, teacherId: ANA, month: "2026-11", data: data("2026-11"), inputKey: "k2" });
      expect(v2).toMatchObject({ teacherId: ANA, month: "2026-11", version: 2, inputKey: "k2", createdByName: "María Coordinadora" });
      expect((await repo.latestReport(ANA, "2026-11"))?.version).toBe(2);
      expect((await repo.latestReports("2026-11")).map((r) => r.version)).toEqual([2]);
      expect(await repo.latestReport(ANA, "2026-10")).toBeNull();
      await repo.auditDownload({ actorId: MARIA, report: v2 });

      const rows = await tx.select().from(supervisionReports).where(eq(supervisionReports.teacherId, ANA));
      expect(rows.map((r) => r.version).sort()).toEqual([1, 2]);
      const entries = await tx
        .select()
        .from(auditLog)
        .where(inArray(auditLog.action, ["supervision.report.generated", "supervision.report.regenerated", "supervision.report.downloaded"]));
      expect(entries.map((e) => e.action).sort()).toEqual([
        "supervision.report.downloaded",
        "supervision.report.generated",
        "supervision.report.regenerated",
      ]);
      expect(JSON.stringify(entries)).not.toContain(SECRET);
    });
  });

  it("serves the 20 seeded topics in order, refuses a taken name and keeps the last one", async () => {
    await inRolledBackTransaction(async (tx) => {
      const repo = new DrizzleSupervisionReportRepository(tx);
      const topics = await repo.topics();
      expect(topics).toHaveLength(20);
      expect(topics[0]).toMatchObject({ name: "Puntualidad", position: 1 });
      expect(topics[0]!.keywords).toContain("puntual*");
      expect(await repo.topicNameTaken(languageKey("PUNTUALIDAD "))).toBe(true);
      expect(await repo.topicNameTaken(languageKey("Puntualidad"), topics[0]!.id)).toBe(false);

      await tx.execute(
        sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt")
            values (${MARIA}, 'María', 'ooc174.m@test.local', true, 'admin', now(), now())`,
      );
      const { id } = await repo.createTopic({ actorId: MARIA, fields: { name: "Nuevo", keywords: ["nuevo*"], position: 21 }, nameKey: "nuevo" });
      await repo.updateTopic({ actorId: MARIA, id, fields: { name: "Nuevo", keywords: ["nuevo*", "otro"], position: 21 }, nameKey: "nuevo", changed: ["keywords"] });
      expect((await repo.topicById(id))?.keywords).toEqual(["nuevo*", "otro"]);
      await repo.retireTopic({ actorId: MARIA, id });
      expect(await repo.topicById(id)).toBeNull();
      for (const topic of topics.slice(1)) await repo.retireTopic({ actorId: MARIA, id: topic.id });
      expect(await repo.liveTopicCount()).toBe(1);
      expect((await auditOf(tx, "supervision.report_topic.retired")).length).toBe(20);
      expect((await auditOf(tx, "supervision.report_topic.created")).length).toBe(1);
      expect((await auditOf(tx, "supervision.report_topic.updated"))[0]?.metadata).toMatchObject({ fields: ["keywords"] });
      await expect(new RetireReportTopicUseCase(repo).run({ actorId: MARIA, id: topics[0]!.id })).rejects.toBeInstanceOf(
        SupervisionReportTopicLastError,
      );
    });
  });

  it("records each send with its outbox row carrying the PDF as a reference, once per attempt (OOC-177)", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await tx.update(teachers).set({ personalEmail: "Ana.Personal@mail.com", status: "inactive" }).where(eq(teachers.id, ANA));
      const repo = new DrizzleSupervisionReportRepository(tx);
      await repo.insertFirstVersions({ actorId: MARIA, month: "2026-11", reports: [{ teacherId: ANA, data: data("2026-11"), inputKey: "k" }] });
      const report = (await repo.latestReport(ANA, "2026-11"))!;

      expect(await repo.teacherContacts([ANA])).toEqual([{ teacherId: ANA, personalEmail: "Ana.Personal@mail.com", active: false }]);
      expect(await repo.reportById(report.id)).toMatchObject({ id: report.id, version: 1 });

      const send = { report, recipient: "Ana.Personal@mail.com", attempt: 1 };
      expect(await repo.recordSends({ actorId: MARIA, month: "2026-11", sends: [send], lot: true })).toBe(1);
      // A second click with the same attempt, in another case: nothing new.
      expect(
        await repo.recordSends({ actorId: MARIA, month: "2026-11", sends: [{ ...send, recipient: "ana.personal@MAIL.com" }], lot: true }),
      ).toBe(0);

      const rows = await tx.select().from(supervisionReportSends).where(eq(supervisionReportSends.teacherId, ANA));
      expect(rows).toHaveLength(1);
      const [row] = await tx.select().from(outbox).where(eq(outbox.id, rows[0]!.outboxId));
      expect(row).toMatchObject({
        templateKey: "supervision_report",
        recipient: "Ana.Personal@mail.com",
        locale: "es-PE",
        isProof: false,
        pushStatus: null,
        attachment: { kind: "supervision_report", reportId: report.id },
        dedupeKey: `supervision_report:${report.id}:ana.personal@mail.com:1`,
      });

      const [sent] = await repo.monthSends("2026-11");
      expect(sent).toMatchObject({ teacherId: ANA, reportId: report.id, version: 1, attempt: 1, delivery: "queued", sentByName: "María Coordinadora" });
      await tx.update(outbox).set({ status: "sent", deliveryStatus: "hard_bounced" }).where(eq(outbox.id, rows[0]!.outboxId));
      expect((await repo.monthSends("2026-11"))[0]!.delivery).toBe("bounced");
      expect(await repo.recordSends({ actorId: MARIA, month: "2026-11", sends: [{ ...send, attempt: 2 }], lot: false })).toBe(1);
      expect((await repo.monthSends("2026-11")).map((s) => s.attempt).sort()).toEqual([1, 2]);

      const entries = await auditOf(tx, "supervision.report.sent");
      expect(entries).toHaveLength(2);
      expect(entries[0]!.metadata).toMatchObject({ teacherId: ANA, month: "2026-11", version: 1, attempt: 1, lot: true });
      expect(JSON.stringify(entries).toLowerCase()).not.toContain("ana.personal");
    });
  });

  describe("the teacher's own sent reports (OOC-178)", () => {
    const BETO = "018f2b5c-1780-7000-8000-000000000006";

    async function seedBeto(tx: Db) {
      await tx.insert(teachers).values({
        id: BETO,
        firstName: "Beto",
        lastName: "Docente",
        email: "91780002@test.local",
        nationalIdType: "DNI",
        nationalId: "91780002",
        phone: "+51900000001",
        nationality: "PE",
        addressLine: "Av. Siempre Viva 2",
        city: "Lima",
        country: "PE",
      });
    }

    async function firstVersions(repo: DrizzleSupervisionReportRepository, month: string, teacherIds: string[]) {
      await repo.insertFirstVersions({
        actorId: MARIA,
        month,
        reports: teacherIds.map((teacherId) => ({ teacherId, data: data(month), inputKey: "k" })),
      });
    }

    async function sendTo(repo: DrizzleSupervisionReportRepository, report: Parameters<typeof repo.auditDownload>[0]["report"], attempt = 1) {
      await repo.recordSends({ actorId: MARIA, month: report.month, sends: [{ report, recipient: "x@mail.com", attempt }], lot: false });
    }

    it("lists only versions with a send, the last sent per month, newest month first", async () => {
      await inRolledBackTransaction(async (tx) => {
        await seed(tx);
        await seedBeto(tx);
        const repo = new DrizzleSupervisionReportRepository(tx);
        // October: v1 sent twice (attempt 1 and 2), then v2 remade and never sent.
        await firstVersions(repo, "2026-10", [ANA, BETO]);
        const octV1 = (await repo.latestReport(ANA, "2026-10"))!;
        await sendTo(repo, octV1, 1);
        await sendTo(repo, octV1, 2);
        await repo.insertNextVersion({ actorId: MARIA, teacherId: ANA, month: "2026-10", data: data("2026-10"), inputKey: "k2" });
        // September: v1 sent, then v2 remade and sent too.
        await firstVersions(repo, "2026-09", [ANA]);
        await sendTo(repo, (await repo.latestReport(ANA, "2026-09"))!);
        const sepV2 = await repo.insertNextVersion({ actorId: MARIA, teacherId: ANA, month: "2026-09", data: data("2026-09"), inputKey: "k2" });
        await sendTo(repo, sepV2);
        // November: generated and only proofed.
        await firstVersions(repo, "2026-11", [ANA]);
        await repo.recordProof({ actorId: MARIA, month: "2026-11", to: "coord@ooc.pe", reports: [(await repo.latestReport(ANA, "2026-11"))!] });
        // Beto's October report is sent, and is not Ana's.
        await sendTo(repo, (await repo.latestReport(BETO, "2026-10"))!);

        const sends = await tx.select().from(supervisionReportSends).where(eq(supervisionReportSends.reportId, octV1.id));
        const firstSentAt = sends.map((s) => s.createdAt).sort((a, b) => a.getTime() - b.getTime())[0];

        const rows = await repo.sentReportsOf(ANA);
        expect(rows.map((r) => [r.month, r.version])).toEqual([
          ["2026-10", 1],
          ["2026-09", 2],
        ]);
        expect(rows[0]).toEqual({ id: octV1.id, month: "2026-10", version: 1, sentAt: firstSentAt });
      });
    });

    it("keeps a sent version whose e-mail failed", async () => {
      await inRolledBackTransaction(async (tx) => {
        await seed(tx);
        const repo = new DrizzleSupervisionReportRepository(tx);
        await firstVersions(repo, "2026-10", [ANA]);
        await sendTo(repo, (await repo.latestReport(ANA, "2026-10"))!);
        const [send] = await tx.select().from(supervisionReportSends).where(eq(supervisionReportSends.teacherId, ANA));
        await tx.update(outbox).set({ status: "failed" }).where(eq(outbox.id, send!.outboxId));

        expect((await repo.sentReportsOf(ANA)).map((r) => r.version)).toEqual([1]);
      });
    });

    it("serves one version only to its own teacher, and only once sent", async () => {
      await inRolledBackTransaction(async (tx) => {
        await seed(tx);
        await seedBeto(tx);
        const repo = new DrizzleSupervisionReportRepository(tx);
        await firstVersions(repo, "2026-10", [ANA]);
        const v1 = (await repo.latestReport(ANA, "2026-10"))!;
        await sendTo(repo, v1);
        const v2 = await repo.insertNextVersion({ actorId: MARIA, teacherId: ANA, month: "2026-10", data: data("2026-10"), inputKey: "k2" });

        expect(await repo.sentReportOf(ANA, v1.id)).toMatchObject({ id: v1.id, teacherId: ANA, version: 1, data: data("2026-10") });
        expect(await repo.sentReportOf(ANA, v2.id)).toBeNull();
        expect(await repo.sentReportOf(BETO, v1.id)).toBeNull();
      });
    });
  });

  it("writes proofs to the outbox only, marked, each with its own key (OOC-177)", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionReportRepository(tx);
      await repo.insertFirstVersions({ actorId: MARIA, month: "2026-11", reports: [{ teacherId: ANA, data: data("2026-11"), inputKey: "k" }] });
      const report = (await repo.latestReport(ANA, "2026-11"))!;
      expect(await repo.recordProof({ actorId: MARIA, month: "2026-11", to: "coord@ooc.pe", reports: [report] })).toBe(1);
      expect(await repo.recordProof({ actorId: MARIA, month: "2026-11", to: "coord@ooc.pe", reports: [report] })).toBe(1);
      const proofs = await tx.select().from(outbox).where(eq(outbox.recipient, "coord@ooc.pe"));
      expect(proofs).toHaveLength(2);
      expect(proofs[0]).toMatchObject({ isProof: true, attachment: { kind: "supervision_report", reportId: report.id } });
      expect(await tx.select().from(supervisionReportSends)).toHaveLength(0);
      const [entry] = await auditOf(tx, "supervision.report.proof_sent");
      expect(entry!.metadata).toEqual({ month: "2026-11", count: 1 });
    });
  });
});
