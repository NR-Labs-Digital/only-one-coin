import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import { SupervisionMetricsMonthInvalidError } from "./errors.js";
import {
  EMPTY_MONTH_ANALYSIS,
  MONTH_ANALYSIS_FIELDS,
  changedMonthAnalysis,
  computeMetricsMonth,
  computeTrend,
  monthTotals,
  monthsEnding,
  normalizeInstitutionalPercent,
  normalizeMonthAnalysis,
  toSupervisionLine,
  type MetricsGroup,
  type MetricsModuleCount,
  type MetricsMonthTotals,
  type MetricsStrength,
  type MetricsSupervisionLine,
  type MetricsSupervisorCount,
  type MetricsTrendSupervisor,
  type MetricsWeakness,
  type MonthAnalysisFields,
} from "./metrics.js";
import type { ISupervisionMetricsRepository, StoredMonthAnalysis } from "./ports/ISupervisionMetricsRepository.js";
import { RISK_MONTH, limaMonth, previousMonth } from "./riskPyramid.js";

/**
 * The monthly supervision metrics panel (OOC-175). Who may call each is the
 * route's permission; here a month is `YYYY-MM` and never after the current
 * one in Lima (the previous one when none is given), and "mine" is always the
 * session's user — never an id from the client.
 */

type Clock = () => Date;

export interface MetricsMonthView {
  month: string;
  scoreThreshold: number;
  institutionalPercent: number;
  current: MetricsMonthTotals;
  previous: MetricsMonthTotals & { month: string };
  groups: MetricsGroup[];
  modules: MetricsModuleCount[];
  supervisors: MetricsSupervisorCount[];
  trend: { months: string[]; supervisors: MetricsTrendSupervisor[] };
  weaknesses: MetricsWeakness[];
  strengths: MetricsStrength[];
}

export interface MyMetricsView {
  month: string;
  total: number;
  withFeedback: number;
  trend: { months: string[]; totals: number[]; withFeedback: number[] };
  items: MetricsSupervisionLine[];
}

export interface MonthAnalysisView extends MonthAnalysisFields {
  month: string;
  updatedAt: Date | null;
  updatedByName: string | null;
}

/** The given month, or the previous one in Lima; refused when malformed or after the current one. */
function resolveMonth(month: string | undefined, now: Date): string {
  const current = limaMonth(now);
  const resolved = month ?? previousMonth(current);
  if (typeof resolved !== "string" || !RISK_MONTH.test(resolved) || resolved > current) {
    throw new SupervisionMetricsMonthInvalidError();
  }
  return resolved;
}

function analysisView(month: string, stored: StoredMonthAnalysis | null): MonthAnalysisView {
  if (!stored) return { month, ...EMPTY_MONTH_ANALYSIS, updatedAt: null, updatedByName: null };
  const fields = Object.fromEntries(MONTH_ANALYSIS_FIELDS.map((f) => [f, stored[f]])) as MonthAnalysisFields;
  return { month, ...fields, updatedAt: stored.updatedAt, updatedByName: stored.updatedByName };
}

export class GetMetricsMonthUseCase extends BaseUseCase<{ month?: string }, MetricsMonthView> {
  constructor(
    private readonly metrics: ISupervisionMetricsRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { month?: string }): Promise<MetricsMonthView> {
    const month = resolveMonth(input.month, this.now());
    const previous = previousMonth(month);
    const months = monthsEnding(month);

    const rules = await this.metrics.rules();
    const current = await this.metrics.monthSupervisions(month);
    const before = await this.metrics.monthSupervisions(previous);
    const activity = await this.metrics.activity({ fromMonth: months[0]!, toMonth: month });

    const result = computeMetricsMonth(current, rules);
    return {
      month,
      scoreThreshold: rules.scoreThreshold,
      institutionalPercent: rules.institutionalPercent,
      current: result.totals,
      previous: { month: previous, ...monthTotals(before) },
      groups: result.groups,
      modules: result.modules,
      supervisors: result.supervisors,
      trend: { months, supervisors: computeTrend(activity, months) },
      weaknesses: result.weaknesses,
      strengths: result.strengths,
    };
  }
}

export class ListSupervisorSupervisionsUseCase extends BaseUseCase<
  { supervisorUserId: string; month?: string },
  MetricsSupervisionLine[]
> {
  constructor(
    private readonly metrics: ISupervisionMetricsRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { supervisorUserId: string; month?: string }): Promise<MetricsSupervisionLine[]> {
    const month = resolveMonth(input.month, this.now());
    const lines = await this.metrics.supervisorLines({ month, supervisorUserId: input.supervisorUserId });
    return lines.map(toSupervisionLine);
  }
}

/** The session's own counts: never a rating, never another supervisor. */
export class GetMyMetricsUseCase extends BaseUseCase<{ actorId: string; month?: string }, MyMetricsView> {
  constructor(
    private readonly metrics: ISupervisionMetricsRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; month?: string }): Promise<MyMetricsView> {
    const month = resolveMonth(input.month, this.now());
    const months = monthsEnding(month);
    const items = (await this.metrics.supervisorLines({ month, supervisorUserId: input.actorId })).map(toSupervisionLine);
    const activity = await this.metrics.activity({ fromMonth: months[0]!, toMonth: month, supervisorUserId: input.actorId });
    const mine = computeTrend(
      activity.filter((a) => a.supervisorUserId === input.actorId),
      months,
    )[0];
    return {
      month,
      total: items.length,
      withFeedback: items.filter((item) => item.hasFeedback).length,
      trend: {
        months,
        totals: mine?.totals ?? months.map(() => 0),
        withFeedback: mine?.withFeedback ?? months.map(() => 0),
      },
      items,
    };
  }
}

export class GetMonthAnalysisUseCase extends BaseUseCase<{ month?: string }, MonthAnalysisView> {
  constructor(
    private readonly metrics: ISupervisionMetricsRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { month?: string }): Promise<MonthAnalysisView> {
    const month = resolveMonth(input.month, this.now());
    return analysisView(month, await this.metrics.analysis(month));
  }
}

export class UpdateMonthAnalysisUseCase extends BaseUseCase<
  { actorId: string; month: string; fields: MonthAnalysisFields },
  MonthAnalysisView
> {
  constructor(
    private readonly metrics: ISupervisionMetricsRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; month: string; fields: MonthAnalysisFields }): Promise<MonthAnalysisView> {
    if (input.month === undefined) throw new SupervisionMetricsMonthInvalidError();
    const month = resolveMonth(input.month, this.now());
    const fields = normalizeMonthAnalysis(input.fields);
    const before = analysisView(month, await this.metrics.analysis(month));
    const changed = changedMonthAnalysis(before, fields);
    if (changed.length === 0) return before;
    await this.metrics.saveAnalysis({ actorId: input.actorId, month, fields, changed });
    return analysisView(month, await this.metrics.analysis(month));
  }
}

export class GetMetricsSettingsUseCase extends BaseUseCase<void, { institutionalPercent: number }> {
  constructor(private readonly metrics: ISupervisionMetricsRepository) {
    super();
  }

  async run(): Promise<{ institutionalPercent: number }> {
    const { institutionalPercent } = await this.metrics.rules();
    return { institutionalPercent };
  }
}

export class UpdateMetricsSettingsUseCase extends BaseUseCase<
  { actorId: string; institutionalPercent: number },
  { institutionalPercent: number }
> {
  constructor(private readonly metrics: ISupervisionMetricsRepository) {
    super();
  }

  async run(input: { actorId: string; institutionalPercent: number }): Promise<{ institutionalPercent: number }> {
    const institutionalPercent = normalizeInstitutionalPercent(input.institutionalPercent);
    const current = (await this.metrics.rules()).institutionalPercent;
    if (current !== institutionalPercent) {
      await this.metrics.updateInstitutionalPercent({ actorId: input.actorId, institutionalPercent });
    }
    return { institutionalPercent };
  }
}
