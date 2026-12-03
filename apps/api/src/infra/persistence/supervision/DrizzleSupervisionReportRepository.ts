import { auditLog, outbox, supervisionReportSends, supervisionReportTopics, supervisionReports, teachers } from "@ooc/db";
import {
  SupervisionReportDataSchema,
  reportDeliveryOf,
  supervisionReportEmail,
  type EmailDeliveryStatus,
  type ISupervisionReportRepository,
  type MonthReportSend,
  type ReportTeacherContact,
  type ReportTeacher,
  type ReportTopic,
  type ReportTopicFields,
  type SentReport,
  type StoredReport,
  type SupervisionRecord,
  type SupervisionReportData,
} from "@ooc/domain";
import { randomUUID } from "node:crypto";
import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import type { OutboxAttachmentRef } from "@/infra/persistence/notification/DrizzleOutboxRepository.js";
import { DrizzleSupervisionRepository } from "./DrizzleSupervisionRepository.js";

/**
 * The monthly teacher reports (OOC-174). `supervision_reports` is append-only
 * (0091): a report is remade by inserting its next version. Every write
 * carries its audit entry in the same transaction — ids, month and version,
 * never the feedback text.
 */

const createdByName = sql<string | null>`(select u."name" from "user" u where u.id = ${supervisionReports.createdByUserId})`;

/** The version has a send record: it reached its teacher's portal (OOC-178). */
const wasSent = sql`exists (select 1 from ${supervisionReportSends} s where s.report_id = ${supervisionReports.id})`;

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

  // The teacher's portal (OOC-178) ------------------------------------------------

  async sentReportsOf(teacherId: string): Promise<SentReport[]> {
    // Qualified by hand: in a select list Drizzle writes the column bare, and a
    // bare "id" inside the subquery would bind to the send row's own id.
    const sentAt = sql<Date>`(select min(s.created_at) from ${supervisionReportSends} s where s.report_id = ${supervisionReports}."id")`;
    const rows = await this.db
      .selectDistinctOn([supervisionReports.month], {
        id: supervisionReports.id,
        month: supervisionReports.month,
        version: supervisionReports.version,
        sentAt: sentAt.mapWith((value: string | Date) => new Date(value)),
      })
      .from(supervisionReports)
      .where(and(eq(supervisionReports.teacherId, teacherId), wasSent))
      .orderBy(desc(supervisionReports.month), desc(supervisionReports.version));
    return rows;
  }

  async sentReportOf(teacherId: string, reportId: string): Promise<StoredReport | null> {
    const [row] = await this.db
      .select({ report: supervisionReports, createdByName })
      .from(supervisionReports)
      .where(and(eq(supervisionReports.id, reportId), eq(supervisionReports.teacherId, teacherId), wasSent))
      .limit(1);
    return row ? toReport(row.report, row.createdByName) : null;
  }

  async auditDownload(input: { actorId: string; report: StoredReport }): Promise<void> {
    await this.db.insert(auditLog).values({
      actorId: input.actorId,
      action: "supervision.report.downloaded",
      targetId: input.report.id,
      metadata: { teacherId: input.report.teacherId, month: input.report.month, version: input.report.version },
    });
  }

  // Sending (OOC-177) -------------------------------------------------------------

  async reportById(id: string): Promise<StoredReport | null> {
    const [row] = await this.db
      .select({ report: supervisionReports, createdByName })
      .from(supervisionReports)
      .where(eq(supervisionReports.id, id))
      .limit(1);
    return row ? toReport(row.report, row.createdByName) : null;
  }

  async teacherContacts(ids: string[]): Promise<ReportTeacherContact[]> {
    if (ids.length === 0) return [];
    const rows = await this.db
      .select({ id: teachers.id, personalEmail: teachers.personalEmail, status: teachers.status })
      .from(teachers)
      .where(inArray(teachers.id, ids));
    return rows.map((row) => ({ teacherId: row.id, personalEmail: row.personalEmail, active: row.status === "active" }));
  }

  async monthSends(month: string): Promise<MonthReportSend[]> {
    const rows = await this.db
      .select({
        teacherId: supervisionReportSends.teacherId,
        reportId: supervisionReportSends.reportId,
        version: supervisionReports.version,
        recipient: supervisionReportSends.recipient,
        attempt: supervisionReportSends.attempt,
        sentAt: supervisionReportSends.createdAt,
        sentByName: sql<string | null>`(select u."name" from "user" u where u.id = ${supervisionReportSends.sentByUserId})`,
        status: outbox.status,
        deliveryStatus: outbox.deliveryStatus,
      })
      .from(supervisionReportSends)
      .innerJoin(supervisionReports, eq(supervisionReports.id, supervisionReportSends.reportId))
      .innerJoin(outbox, eq(outbox.id, supervisionReportSends.outboxId))
      .where(eq(supervisionReportSends.month, month));
    return rows.map(({ status, deliveryStatus, ...row }) => ({
      ...row,
      delivery: reportDeliveryOf(status as "pending" | "sent" | "blocked" | "failed", deliveryStatus as EmailDeliveryStatus | null),
    }));
  }

  async recordSends(input: {
    actorId: string;
    month: string;
    sends: { report: StoredReport; recipient: string; attempt: number }[];
    lot: boolean;
  }): Promise<number> {
    if (input.sends.length === 0) return 0;
    return this.db.transaction(async (tx) => {
      let written = 0;
      for (const send of input.sends) {
        const email = supervisionReportEmail({ reportId: send.report.id, data: send.report.data, to: send.recipient, attempt: send.attempt });
        const attachment: OutboxAttachmentRef = { kind: "supervision_report", reportId: send.report.id };
        // The dedupe key names version, address and attempt: a second click
        // finds the row there and writes nothing.
        const [row] = await tx
          .insert(outbox)
          .values({
            channel: "email",
            templateKey: email.templateKey,
            recipient: email.to,
            locale: email.locale,
            vars: email.vars,
            dedupeKey: email.dedupeKey,
            attachment,
          })
          .onConflictDoNothing({ target: outbox.dedupeKey })
          .returning({ id: outbox.id });
        if (!row) continue;
        const [sent] = await tx
          .insert(supervisionReportSends)
          .values({
            reportId: send.report.id,
            teacherId: send.report.teacherId,
            month: input.month,
            recipient: email.to,
            attempt: send.attempt,
            outboxId: row.id,
            sentByUserId: input.actorId,
          })
          .returning({ id: supervisionReportSends.id });
        // Never the address (CLAUDE.md §8): the version and the attempt say which.
        await tx.insert(auditLog).values({
          actorId: input.actorId,
          action: "supervision.report.sent",
          targetId: send.report.id,
          metadata: {
            teacherId: send.report.teacherId,
            month: input.month,
            version: send.report.version,
            attempt: send.attempt,
            lot: input.lot,
            sendId: sent!.id,
          },
        });
        written++;
      }
      return written;
    });
  }

  async recordProof(input: { actorId: string; month: string; to: string; reports: StoredReport[] }): Promise<number> {
    if (input.reports.length === 0) return 0;
    return this.db.transaction(async (tx) => {
      await tx.insert(outbox).values(
        input.reports.map((report) => {
          const email = supervisionReportEmail({ reportId: report.id, data: report.data, to: input.to, attempt: 1 });
          const attachment: OutboxAttachmentRef = { kind: "supervision_report", reportId: report.id };
          return {
            channel: "email",
            templateKey: email.templateKey,
            recipient: email.to,
            locale: email.locale,
            vars: email.vars,
            // Every proof is its own message: asking twice sends twice.
            dedupeKey: `supervision_report_proof:${randomUUID()}`,
            isProof: true,
            attachment,
          };
        }),
      );
      await tx.insert(auditLog).values({
        actorId: input.actorId,
        action: "supervision.report.proof_sent",
        targetId: "supervision_reports",
        metadata: { month: input.month, count: input.reports.length },
      });
      return input.reports.length;
    });
  }
}
