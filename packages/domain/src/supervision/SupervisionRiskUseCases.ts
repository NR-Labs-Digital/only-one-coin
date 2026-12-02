import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import {
  SupervisionRiskFieldInvalidError,
  SupervisionRiskMonthClosedError,
  SupervisionRiskMonthInvalidError,
  SupervisionRiskMonthNotClosableError,
  SupervisionRiskTeacherNotInMonthError,
} from "./errors.js";
import type { ISupervisionRiskRepository } from "./ports/ISupervisionRiskRepository.js";
import {
  MAX_RISK_REASON_LENGTH,
  RISK_LEVELS,
  RISK_MONTH,
  changedRiskRules,
  computeRiskMonth,
  limaMonth,
  normalizeRiskRules,
  previousMonth,
  type RiskAdjustment,
  type RiskMonthIncident,
  type RiskLevel,
  type RiskRow,
  type RiskRules,
} from "./riskPyramid.js";

/**
 * The monthly risk pyramid (OOC-214). Who may call each is the route's
 * permission; here a month is `YYYY-MM` and never after the current one in
 * Lima, a closed month is read from what was frozen at the close, and the
 * actor is always the session's user.
 */

type Clock = () => Date;

export interface RiskRowView extends RiskRow {
  previousLevel: RiskLevel | null;
  /** The previous month is still open, so its level was computed today and can still change. */
  previousProvisional: boolean;
}

export interface RiskMonthView {
  month: string;
  closed: { closedAt: Date; closedByName: string | null } | null;
  /** Records after the close that are not in the pyramid; 0 while the month is open. */
  lateRecords: number;
  levelCounts: Record<RiskLevel, number>;
  rows: RiskRowView[];
}

/** A valid month that is not after the current one in Lima. */
function assertMonth(month: string, now: Date): void {
  if (typeof month !== "string" || !RISK_MONTH.test(month) || month > limaMonth(now)) {
    throw new SupervisionRiskMonthInvalidError();
  }
}

/** The month's rows: stored when it is closed, computed from today's data when open. */
async function monthRows(
  repo: ISupervisionRiskRepository,
  month: string,
): Promise<{ closed: Awaited<ReturnType<ISupervisionRiskRepository["closedMonth"]>>; rows: RiskRow[] }> {
  const closed = await repo.closedMonth(month);
  if (closed) return { closed, rows: closed.rows };
  return { closed: null, rows: computeRiskMonth(await repo.snapshot(month)) };
}

export class GetRiskMonthUseCase extends BaseUseCase<{ month?: string }, RiskMonthView> {
  constructor(
    private readonly risk: ISupervisionRiskRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { month?: string }): Promise<RiskMonthView> {
    const month = input.month ?? previousMonth(limaMonth(this.now()));
    assertMonth(month, this.now());

    const { closed, rows } = await monthRows(this.risk, month);
    const previous = await monthRows(this.risk, previousMonth(month));
    const previousLevels = new Map(previous.rows.map((r) => [r.teacherId, r.finalLevel]));
    const previousProvisional = previous.closed === null;

    const levelCounts = Object.fromEntries(RISK_LEVELS.map((level) => [level, 0])) as Record<RiskLevel, number>;
    for (const row of rows) levelCounts[row.finalLevel] += 1;

    return {
      month,
      closed: closed ? { closedAt: closed.closedAt, closedByName: closed.closedByName } : null,
      lateRecords: closed ? await this.risk.lateRecords(month, closed.closedAt) : 0,
      levelCounts,
      rows: rows.map((row) => {
        const previousLevel = previousLevels.get(row.teacherId) ?? null;
        return { ...row, previousLevel, previousProvisional: previousLevel !== null && previousProvisional };
      }),
    };
  }
}

export class AdjustRiskLevelUseCase extends BaseUseCase<
  { actorId: string; month: string; teacherId: string; level: RiskLevel | null; reason: string },
  void
> {
  constructor(
    private readonly risk: ISupervisionRiskRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; month: string; teacherId: string; level: RiskLevel | null; reason: string }): Promise<void> {
    assertMonth(input.month, this.now());
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (reason.length === 0 || reason.length > MAX_RISK_REASON_LENGTH) throw new SupervisionRiskFieldInvalidError({ path: "reason" });
    if (input.level !== null && !RISK_LEVELS.includes(input.level)) throw new SupervisionRiskFieldInvalidError({ path: "level" });

    // A closed month answers 409 before a missing teacher answers 404; the
    // repository re-checks under the month's lock.
    if (await this.risk.closedMonth(input.month)) throw new SupervisionRiskMonthClosedError();
    const rows = computeRiskMonth(await this.risk.snapshot(input.month));
    if (!rows.some((row) => row.teacherId === input.teacherId)) throw new SupervisionRiskTeacherNotInMonthError();

    await this.risk.adjust({ actorId: input.actorId, month: input.month, teacherId: input.teacherId, level: input.level, reason });
  }
}

export class ListRiskAdjustmentsUseCase extends BaseUseCase<{ month: string; teacherId: string }, RiskAdjustment[]> {
  constructor(
    private readonly risk: ISupervisionRiskRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { month: string; teacherId: string }): Promise<RiskAdjustment[]> {
    assertMonth(input.month, this.now());
    return this.risk.adjustmentHistory(input.month, input.teacherId);
  }
}

/** A teacher's incidents in a month, for the pyramid's row detail (OOC-214). */
export class ListRiskIncidentsUseCase extends BaseUseCase<{ month: string; teacherId: string }, RiskMonthIncident[]> {
  constructor(
    private readonly risk: ISupervisionRiskRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { month: string; teacherId: string }): Promise<RiskMonthIncident[]> {
    assertMonth(input.month, this.now());
    return this.risk.monthIncidents(input.month, input.teacherId);
  }
}

export class CloseRiskMonthUseCase extends BaseUseCase<{ actorId: string; month: string }, { teachers: number }> {
  constructor(
    private readonly risk: ISupervisionRiskRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; month: string }): Promise<{ teachers: number }> {
    assertMonth(input.month, this.now());
    // Only a month that has ended in Lima; the current one is still being recorded.
    if (input.month >= limaMonth(this.now())) throw new SupervisionRiskMonthNotClosableError();
    return this.risk.close({ actorId: input.actorId, month: input.month, compute: computeRiskMonth });
  }
}

export class GetRiskRulesUseCase extends BaseUseCase<void, { rules: RiskRules; criteria: { key: string; label: string }[] }> {
  constructor(private readonly risk: ISupervisionRiskRepository) {
    super();
  }

  async run(): Promise<{ rules: RiskRules; criteria: { key: string; label: string }[] }> {
    const [rules, criteria] = await Promise.all([this.risk.rules(), this.risk.currentCriteria()]);
    return { rules, criteria };
  }
}

export class UpdateRiskRulesUseCase extends BaseUseCase<{ actorId: string; rules: RiskRules }, RiskRules> {
  constructor(private readonly risk: ISupervisionRiskRepository) {
    super();
  }

  async run(input: { actorId: string; rules: RiskRules }): Promise<RiskRules> {
    const criteria = await this.risk.currentCriteria();
    const rules = normalizeRiskRules(
      input.rules,
      criteria.map((c) => c.key),
    );
    const changed = changedRiskRules(await this.risk.rules(), rules);
    if (changed.length === 0) return rules;
    await this.risk.updateRules({ actorId: input.actorId, rules, changed });
    return rules;
  }
}
