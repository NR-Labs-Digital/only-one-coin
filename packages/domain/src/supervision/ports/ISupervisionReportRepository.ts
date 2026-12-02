import type { SupervisionReportData } from "../report/SupervisionReport.js";
import type { ReportTopic, ReportTopicFields } from "../report/reportTopics.js";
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

/** A teacher of the board, as the report names them. */
export interface ReportTeacher {
  teacherId: string;
  teacherName: string;
  teacherFirstName: string;
}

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
  /** Audits `supervision_report.downloaded`. */
  auditDownload(input: { actorId: string; report: StoredReport }): Promise<void>;
}
