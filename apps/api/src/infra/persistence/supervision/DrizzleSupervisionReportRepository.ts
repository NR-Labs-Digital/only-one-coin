import { auditLog, supervisionReportTopics, supervisionReports, teachers } from "@ooc/db";
import {
  SupervisionReportDataSchema,
  type ISupervisionReportRepository,
  type ReportTeacher,
  type ReportTopic,
  type ReportTopicFields,
  type StoredReport,
  type SupervisionRecord,
  type SupervisionReportData,
} from "@ooc/domain";
import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { DrizzleSupervisionRepository } from "./DrizzleSupervisionRepository.js";

/**
 * The monthly teacher reports (OOC-174). `supervision_reports` is append-only
 * (0091): a report is remade by inserting its next version. Every write
 * carries its audit entry in the same transaction — ids, month and version,
 * never the feedback text.
 */

const createdByName = sql<string | null>`(select u."name" from "user" u where u.id = ${supervisionReports.createdByUserId})`;

const toTopic = (row: typeof supervisionReportTopics.$inferSelect): ReportTopic => ({
  id: row.id,
  name: row.name,
  keywords: row.keywords,
  position: row.position,
});

const toReport = (row: typeof supervisionReports.$inferSelect, byName: string | null): StoredReport => ({
  id: row.id,
  teacherId: row.teacherId,
  month: row.month,
  version: row.version,
  data: SupervisionReportDataSchema.parse(row.data),
  inputKey: row.inputKey,
  createdAt: row.createdAt,
  createdByName: byName,
});

export class DrizzleSupervisionReportRepository implements ISupervisionReportRepository {
  private readonly supervisions: DrizzleSupervisionRepository;

  constructor(private readonly db: Db) {
    this.supervisions = new DrizzleSupervisionRepository(db);
  }

  // Topics -----------------------------------------------------------------------

  async topics(): Promise<ReportTopic[]> {
    const rows = await this.db
      .select()
      .from(supervisionReportTopics)
      .where(isNull(supervisionReportTopics.deletedAt))
      .orderBy(asc(supervisionReportTopics.position), asc(supervisionReportTopics.name));
    return rows.map(toTopic);
  }

  async topicById(id: string): Promise<ReportTopic | null> {
    const [row] = await this.db
      .select()
      .from(supervisionReportTopics)
      .where(and(eq(supervisionReportTopics.id, id), isNull(supervisionReportTopics.deletedAt)))
      .limit(1);
    return row ? toTopic(row) : null;
  }

  async topicNameTaken(nameKey: string, exceptId?: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: supervisionReportTopics.id })
      .from(supervisionReportTopics)
      .where(
        and(
          eq(supervisionReportTopics.nameKey, nameKey),
          isNull(supervisionReportTopics.deletedAt),
          exceptId === undefined ? undefined : ne(supervisionReportTopics.id, exceptId),
        ),
      )
      .limit(1);
    return row !== undefined;
  }

  async liveTopicCount(): Promise<number> {
    const [row] = await this.db.select({ total: count() }).from(supervisionReportTopics).where(isNull(supervisionReportTopics.deletedAt));
    return row?.total ?? 0;
  }

  async createTopic(input: { actorId: string; fields: ReportTopicFields; nameKey: string }): Promise<{ id: string }> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(supervisionReportTopics)
        .values({ ...input.fields, nameKey: input.nameKey })
        .returning({ id: supervisionReportTopics.id });
      const id = row!.id;
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.report_topic.created",
        targetId: id,
        metadata: { topicId: id },
      });
      return { id };
    });
  }

  async updateTopic(input: { actorId: string; id: string; fields: ReportTopicFields; nameKey: string; changed: string[] }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(supervisionReportTopics)
        .set({ ...input.fields, nameKey: input.nameKey, updatedAt: new Date() })
        .where(and(eq(supervisionReportTopics.id, input.id), isNull(supervisionReportTopics.deletedAt)));
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.report_topic.updated",
        targetId: input.id,
        metadata: { topicId: input.id, fields: input.changed },
      });
    });
  }

  async retireTopic(input: { actorId: string; id: string }): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(supervisionReportTopics)
        .set({ deletedAt: new Date(), updatedAt: new Date() })
        .where(and(eq(supervisionReportTopics.id, input.id), isNull(supervisionReportTopics.deletedAt)));
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.report_topic.retired",
        targetId: input.id,
        metadata: { topicId: input.id },
      });
    });
  }

  // Reports ----------------------------------------------------------------------

  monthSupervisions(month: string): Promise<SupervisionRecord[]> {
    return this.supervisions.monthRecords(month);
  }

  async teachers(ids: string[]): Promise<ReportTeacher[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select({ id: teachers.id, firstName: teachers.firstName, lastName: teachers.lastName })
      .from(teachers)
      .where(inArray(teachers.id, ids));
    return rows.map((row) => ({
      teacherId: row.id,
      teacherName: `${row.firstName} ${row.lastName}`,
      teacherFirstName: row.firstName.split(" ")[0] ?? row.firstName,
    }));
  }

  async latestReports(month: string): Promise<StoredReport[]> {
    const rows = await this.db
      .selectDistinctOn([supervisionReports.teacherId], { report: supervisionReports, createdByName })
      .from(supervisionReports)
      .where(eq(supervisionReports.month, month))
      .orderBy(supervisionReports.teacherId, desc(supervisionReports.version));
    return rows.map((row) => toReport(row.report, row.createdByName));
  }

  async latestReport(teacherId: string, month: string): Promise<StoredReport | null> {
    const [row] = await this.db
      .select({ report: supervisionReports, createdByName })
      .from(supervisionReports)
      .where(and(eq(supervisionReports.teacherId, teacherId), eq(supervisionReports.month, month)))
      .orderBy(desc(supervisionReports.version))
      .limit(1);
    return row ? toReport(row.report, row.createdByName) : null;
  }

  async insertFirstVersions(input: {
    actorId: string;
    month: string;
    reports: { teacherId: string; data: SupervisionReportData; inputKey: string }[];
  }): Promise<number> {
    if (input.reports.length === 0) return 0;
    return this.db.transaction(async (tx) => {
      // Two clicks at once: the unique (teacher, month, version) keeps one.
      const inserted = await tx
        .insert(supervisionReports)
        .values(
          input.reports.map((r) => ({
            teacherId: r.teacherId,
            month: input.month,
            version: 1,
            data: r.data,
            inputKey: r.inputKey,
            createdByUserId: input.actorId,
          })),
        )
        .onConflictDoNothing()
        .returning({ id: supervisionReports.id, teacherId: supervisionReports.teacherId });
      // One entry per report: the target is the version, as for a remake.
      if (inserted.length > 0) {
        await tx.insert(auditLog).values(
          inserted.map((r) => ({
            actorId: input.actorId,
            action: "supervision.report.generated",
            targetId: r.id,
            metadata: { teacherId: r.teacherId, month: input.month, version: 1 },
          })),
        );
      }
      return inserted.length;
    });
  }

  async insertNextVersion(input: {
    actorId: string;
    teacherId: string;
    month: string;
    data: SupervisionReportData;
    inputKey: string;
  }): Promise<StoredReport> {
    const id = await this.db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`supervision_report:${input.teacherId}:${input.month}`}))`);
      const [last] = await tx
        .select({ version: supervisionReports.version })
        .from(supervisionReports)
        .where(and(eq(supervisionReports.teacherId, input.teacherId), eq(supervisionReports.month, input.month)))
        .orderBy(desc(supervisionReports.version))
        .limit(1);
      const version = (last?.version ?? 0) + 1;
      const [row] = await tx
        .insert(supervisionReports)
        .values({
          teacherId: input.teacherId,
          month: input.month,
          version,
          data: input.data,
          inputKey: input.inputKey,
          createdByUserId: input.actorId,
        })
        .returning({ id: supervisionReports.id });
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.report.regenerated",
        targetId: row!.id,
        metadata: { teacherId: input.teacherId, month: input.month, version },
      });
      return row!.id;
    });
    const [row] = await this.db
      .select({ report: supervisionReports, createdByName })
      .from(supervisionReports)
      .where(eq(supervisionReports.id, id));
    return toReport(row!.report, row!.createdByName);
  }

  async auditDownload(input: { actorId: string; report: StoredReport }): Promise<void> {
    await this.db.insert(auditLog).values({
      actorId: input.actorId,
      action: "supervision.report.downloaded",
      targetId: input.report.id,
      metadata: { teacherId: input.report.teacherId, month: input.report.month, version: input.report.version },
    });
  }
}
