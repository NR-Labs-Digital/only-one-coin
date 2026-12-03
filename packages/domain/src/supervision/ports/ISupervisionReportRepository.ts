import type { SupervisionReportData } from "../report/SupervisionReport.js";
import type { ReportTopic, ReportTopicFields } from "../report/reportTopics.js";
import type { ReportSendRecord } from "../report/reportSends.js";
import type { SupervisionRecord } from "../Supervision.js";

/** One version of a teacher's monthly report (OOC-174). */
export interface StoredReport {
  id: string;
  teacherId: string;
  month: string;
  version: number;
  data: SupervisionReportData;
  inputKey: string;
  createdAt: Date;
  createdByName: string | null;
}

/** A version that went out to its teacher (OOC-178): the portal lists these. */
export interface SentReport {
  id: string;
  month: string;
  version: number;
  /** The first send of this version. */
  sentAt: Date;
}

/** A teacher of the board, as the report names them. */
export interface ReportTeacher {
  teacherId: string;
  teacherName: string;
  teacherFirstName: string;
}

/** How the report reaches the teacher (OOC-177): the personal e-mail of the file, and whether they are on the board. */
export interface ReportTeacherContact {
  teacherId: string;
  personalEmail: string | null;
  active: boolean;
}

/** One attempt of sending a report version (OOC-177), with its teacher. */
export type MonthReportSend = ReportSendRecord & { teacherId: string };

/** Where the teacher reports (OOC-174) live. Every write carries its audit entry in the same transaction. */
export interface ISupervisionReportRepository {
  /** Live topics, by position then name. */
  topics(): Promise<ReportTopic[]>;
  /** A live topic; null when missing or retired. */
  topicById(id: string): Promise<ReportTopic | null>;
  /** Whether another live topic (not `exceptId`) has this name key. */
  topicNameTaken(nameKey: string, exceptId?: string): Promise<boolean>;
  liveTopicCount(): Promise<number>;
  /** Audits `supervision.report_topic_created`. */
  createTopic(input: { actorId: string; fields: ReportTopicFields; nameKey: string }): Promise<{ id: string }>;
  /** Audits `supervision.report_topic_updated` with the changed field names. */
  updateTopic(input: { actorId: string; id: string; fields: ReportTopicFields; nameKey: string; changed: string[] }): Promise<void>;
  /** Audits `supervision.report_topic_retired`. */
  retireTopic(input: { actorId: string; id: string }): Promise<void>;

  /** Live supervisions of non-demo teachers whose class day falls in the month. */
  monthSupervisions(month: string): Promise<SupervisionRecord[]>;
  /** The teachers' names today, demo ones included only if asked by id. */
  teachers(ids: string[]): Promise<ReportTeacher[]>;
  /** The newest version of each teacher's report of the month. */
  latestReports(month: string): Promise<StoredReport[]>;
  latestReport(teacherId: string, month: string): Promise<StoredReport | null>;
  /** Version 1 of each, ON CONFLICT DO NOTHING; how many were inserted. Audits `supervision_report.generated`. */
  insertFirstVersions(input: {
    actorId: string;
    month: string;
    reports: { teacherId: string; data: SupervisionReportData; inputKey: string }[];
  }): Promise<number>;
  /** The next version, under the (teacher, month) lock. Audits `supervision_report.regenerated`. */
  insertNextVersion(input: {
    actorId: string;
    teacherId: string;
    month: string;
    data: SupervisionReportData;
    inputKey: string;
  }): Promise<StoredReport>;
  /** One version by id (the e-mail's attachment, OOC-177). */
  reportById(id: string): Promise<StoredReport | null>;
  teacherContacts(ids: string[]): Promise<ReportTeacherContact[]>;
  /** Every send attempt of the month's reports, with what became of each e-mail. */
  monthSends(month: string): Promise<MonthReportSend[]>;
  /**
   * One transaction: per attempt, the outbox row (the PDF as a reference) and
   * the send record — the record only when the outbox row was new, so an
   * attempt raced by another click writes nothing. One
   * `supervision.report.sent` per attempt written. How many were written.
   */
  recordSends(input: {
    actorId: string;
    month: string;
    sends: { report: StoredReport; recipient: string; attempt: number }[];
    lot: boolean;
  }): Promise<number>;
  /** Proof rows in the outbox (`is_proof`), no send record; audits `supervision.report.proof_sent`. */
  recordProof(input: { actorId: string; month: string; to: string; reports: StoredReport[] }): Promise<number>;
  /**
   * The teacher's portal (OOC-178): per month, the newest version with at
   * least one send record (any attempt, whatever became of the e-mail —
   * proofs write none), newest month first.
   */
  sentReportsOf(teacherId: string): Promise<SentReport[]>;
  /** One version, only when it is the teacher's and has a send record. */
  sentReportOf(teacherId: string, reportId: string): Promise<StoredReport | null>;
  /** Audits `supervision_report.downloaded`. */
  auditDownload(input: { actorId: string; report: StoredReport }): Promise<void>;
}
