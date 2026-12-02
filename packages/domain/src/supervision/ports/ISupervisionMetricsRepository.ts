import type {
  MetricsActivityInput,
  MetricsLineInput,
  MetricsRules,
  MetricsSupervisionInput,
  MonthAnalysisField,
  MonthAnalysisFields,
} from "../metrics.js";

/** The month's analysis as stored: the five texts and who last wrote them. */
export interface StoredMonthAnalysis extends MonthAnalysisFields {
  month: string;
  updatedAt: Date;
  updatedByName: string | null;
}

/**
 * Where the supervision metrics (OOC-175) read from. Every read is of live
 * supervisions of non-demo teachers, by the class day; every write carries
 * its audit entry in the same transaction.
 */
export interface ISupervisionMetricsRepository {
  /** `risk_score_threshold` and `supervision_institutional_percent` in force. */
  rules(): Promise<MetricsRules>;
  /** The month's supervisions with their ratings and form version. */
  monthSupervisions(month: string): Promise<MetricsSupervisionInput[]>;
  /** Supervisions from the first day of `fromMonth` to the last of `toMonth`, optionally of one supervisor. */
  activity(input: { fromMonth: string; toMonth: string; supervisorUserId?: string }): Promise<MetricsActivityInput[]>;
  /** A supervisor's supervisions of the month, by class day then record. */
  supervisorLines(input: { month: string; supervisorUserId: string }): Promise<MetricsLineInput[]>;
  analysis(month: string): Promise<StoredMonthAnalysis | null>;
  /** Upserts the month's row. Audits `supervision.month_analysis_updated` `{month, fields}`. */
  saveAnalysis(input: { actorId: string; month: string; fields: MonthAnalysisFields; changed: MonthAnalysisField[] }): Promise<void>;
  /** Audits `supervision.metrics_settings_updated` `{fields}`. */
  updateInstitutionalPercent(input: { actorId: string; institutionalPercent: number }): Promise<void>;
}
