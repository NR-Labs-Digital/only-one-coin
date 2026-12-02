import type {
  RiskAdjustment,
  RiskLevel,
  RiskMonthIncident,
  RiskMonthSnapshot,
  RiskRow,
  RiskRules,
} from "../riskPyramid.js";

/** A closed month of the risk pyramid (OOC-214): the rules and rows frozen at the close. */
export interface RiskClosedMonth {
  month: string;
  closedAt: Date;
  closedByName: string | null;
  rules: RiskRules;
  rows: RiskRow[];
}

/** Where the risk pyramid (OOC-214) lives. Every write carries its audit entry in the same transaction. */
export interface ISupervisionRiskRepository {
  rules(): Promise<RiskRules>;
  /** Criterion keys of the newest form version — what respectCriterionKey may name. */
  currentCriteria(): Promise<{ key: string; label: string }[]>;
  updateRules(input: { actorId: string; rules: RiskRules; changed: string[] }): Promise<void>;
  /** Live (not closed) inputs of the month, with the latest adjustment per teacher and today's rules. */
  snapshot(month: string): Promise<RiskMonthSnapshot>;
  closedMonth(month: string): Promise<RiskClosedMonth | null>;
  /** Newest first. */
  adjustmentHistory(month: string, teacherId: string): Promise<RiskAdjustment[]>;
  /** The teacher's live incidents whose day falls in the month, newest day first. */
  monthIncidents(month: string, teacherId: string): Promise<RiskMonthIncident[]>;
  /** Under the month's advisory lock; SupervisionRiskMonthClosedError when closed. Audits `supervision.risk_adjusted`. */
  adjust(input: { actorId: string; month: string; teacherId: string; level: RiskLevel | null; reason: string }): Promise<void>;
  /** Under the lock: re-checks closed, reads the snapshot in the same transaction, stores compute(snapshot). Audits `supervision.risk_month_closed`. */
  close(input: { actorId: string; month: string; compute: (s: RiskMonthSnapshot) => RiskRow[] }): Promise<{ teachers: number }>;
  /** Records of a closed month created, updated or retired after closedAt (spec, "Fechar o mês"). */
  lateRecords(month: string, closedAt: Date): Promise<number>;
}
