import { languageKey } from "../catalog/courseLanguage.js";
import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import {
  SupervisionReportEmptyError,
  SupervisionReportMonthInvalidError,
  SupervisionReportMonthOpenError,
  SupervisionReportNotFoundError,
  SupervisionReportTopicLastError,
  SupervisionReportTopicNameTakenError,
  SupervisionReportTopicNotFoundError,
} from "./errors.js";
import type { ISupervisionReportRepository, ReportTeacher, StoredReport } from "./ports/ISupervisionReportRepository.js";
import {
  buildSupervisionReport,
  qualifySupervisions,
  reportInputKey,
  type ModuleLabels,
  type QualifiedSupervision,
} from "./report/SupervisionReport.js";
import { normalizeReportTopicFields, type ReportTopic, type ReportTopicFields } from "./report/reportTopics.js";
import { RISK_MONTH, limaMonth } from "./riskPyramid.js";

/**
 * The monthly teacher reports (OOC-174). Who may call each is the route's
 * permission (`supervision.reports`, topics `supervision.configure`). A
 * report is frozen when generated; remaking it inserts the next version.
 */

type Clock = () => Date;

export interface SupervisionReportRow {
  teacherId: string;
  teacherName: string;
  /** Supervisions that would make a card today. */
  qualified: number;
  report: { version: number; createdAt: Date; createdByName: string | null } | null;
  /** The report was built from other supervisions than today's. */
  stale: boolean;
}

export interface SupervisionReportMonthView {
  month: string;
  /** Only a month that has ended in Lima. */
  canGenerate: boolean;
  rows: SupervisionReportRow[];
}

function assertMonth(month: string, now: Date): void {
  if (typeof month !== "string" || !RISK_MONTH.test(month) || month > limaMonth(now)) {
    throw new SupervisionReportMonthInvalidError();
  }
}

/** Today's qualified supervisions of the month, per teacher. */
async function qualifiedByTeacher(repo: ISupervisionReportRepository, month: string): Promise<Map<string, QualifiedSupervision[]>> {
  const byTeacher = new Map<string, QualifiedSupervision[]>();
  for (const q of qualifySupervisions(await repo.monthSupervisions(month))) {
    const list = byTeacher.get(q.record.teacherId) ?? [];
    list.push(q);
    byTeacher.set(q.record.teacherId, list);
  }
  return byTeacher;
}

function build(teacher: ReportTeacher, month: string, qualified: QualifiedSupervision[], topics: ReportTopic[], labels: ModuleLabels) {
  return buildSupervisionReport({
    teacherName: teacher.teacherName,
    teacherFirstName: teacher.teacherFirstName,
    month,
    qualified,
    topics,
    labels,
  });
}

export class ListSupervisionReportsUseCase extends BaseUseCase<{ month: string }, SupervisionReportMonthView> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { month: string }): Promise<SupervisionReportMonthView> {
    const now = this.now();
    assertMonth(input.month, now);
    const [byTeacher, latest] = await Promise.all([qualifiedByTeacher(this.reports, input.month), this.reports.latestReports(input.month)]);
    const reportOf = new Map(latest.map((r) => [r.teacherId, r]));
    const ids = [...new Set([...byTeacher.keys(), ...reportOf.keys()])];
    const teachers = await this.reports.teachers(ids);
    const rows = teachers.map((t): SupervisionReportRow => {
      const qualified = byTeacher.get(t.teacherId) ?? [];
      const report = reportOf.get(t.teacherId);
      return {
        teacherId: t.teacherId,
        teacherName: t.teacherName,
        qualified: qualified.length,
        report: report ? { version: report.version, createdAt: report.createdAt, createdByName: report.createdByName } : null,
        stale: report ? report.inputKey !== reportInputKey(qualified) : false,
      };
    });
    rows.sort((a, b) => a.teacherName.localeCompare(b.teacherName, "es"));
    return { month: input.month, canGenerate: input.month < limaMonth(now), rows };
  }
}

/** Version 1 for every teacher with qualified supervisions and no report yet; the others stay as they are. */
export class GenerateSupervisionReportsUseCase extends BaseUseCase<{ actorId: string; month: string }, { created: number }> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly labels: ModuleLabels,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; month: string }): Promise<{ created: number }> {
    const now = this.now();
    assertMonth(input.month, now);
    if (input.month >= limaMonth(now)) throw new SupervisionReportMonthOpenError();
    const [byTeacher, latest, topics] = await Promise.all([
      qualifiedByTeacher(this.reports, input.month),
      this.reports.latestReports(input.month),
      this.reports.topics(),
    ]);
    const has = new Set(latest.map((r) => r.teacherId));
    const missing = [...byTeacher.keys()].filter((id) => !has.has(id));
    if (missing.length === 0) return { created: 0 };
    const teachers = await this.reports.teachers(missing);
    const created = await this.reports.insertFirstVersions({
      actorId: input.actorId,
      month: input.month,
      reports: teachers.map((t) => {
        const qualified = byTeacher.get(t.teacherId)!;
        return { teacherId: t.teacherId, data: build(t, input.month, qualified, topics, this.labels), inputKey: reportInputKey(qualified) };
      }),
    });
    return { created };
  }
}

/** The next version of one teacher's report, from today's supervisions. */
export class RegenerateSupervisionReportUseCase extends BaseUseCase<
  { actorId: string; teacherId: string; month: string },
  StoredReport
> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly labels: ModuleLabels,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; teacherId: string; month: string }): Promise<StoredReport> {
    assertMonth(input.month, this.now());
    if (!(await this.reports.latestReport(input.teacherId, input.month))) throw new SupervisionReportNotFoundError();
    const qualified = (await qualifiedByTeacher(this.reports, input.month)).get(input.teacherId) ?? [];
    if (qualified.length === 0) throw new SupervisionReportEmptyError();
    const [[teacher], topics] = await Promise.all([this.reports.teachers([input.teacherId]), this.reports.topics()]);
    if (!teacher) throw new SupervisionReportNotFoundError();
    return this.reports.insertNextVersion({
      actorId: input.actorId,
      teacherId: input.teacherId,
      month: input.month,
      data: build(teacher, input.month, qualified, topics, this.labels),
      inputKey: reportInputKey(qualified),
    });
  }
}

/** The current version, for the PDF; every download is audited. */
export class GetSupervisionReportUseCase extends BaseUseCase<{ actorId: string; teacherId: string; month: string }, StoredReport> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; teacherId: string; month: string }): Promise<StoredReport> {
    assertMonth(input.month, this.now());
    const report = await this.reports.latestReport(input.teacherId, input.month);
    if (!report) throw new SupervisionReportNotFoundError();
    await this.reports.auditDownload({ actorId: input.actorId, report });
    return report;
  }
}

// Topics -----------------------------------------------------------------------

const TOPIC_FIELDS: (keyof ReportTopicFields)[] = ["name", "keywords", "position"];

export class ListReportTopicsUseCase extends BaseUseCase<void, ReportTopic[]> {
  constructor(private readonly reports: ISupervisionReportRepository) {
    super();
  }

  run(): Promise<ReportTopic[]> {
    return this.reports.topics();
  }
}

export class CreateReportTopicUseCase extends BaseUseCase<{ actorId: string; fields: ReportTopicFields }, { id: string }> {
  constructor(private readonly reports: ISupervisionReportRepository) {
    super();
  }

  async run(input: { actorId: string; fields: ReportTopicFields }): Promise<{ id: string }> {
    const fields = normalizeReportTopicFields(input.fields);
    const nameKey = languageKey(fields.name);
    if (await this.reports.topicNameTaken(nameKey)) throw new SupervisionReportTopicNameTakenError();
    return this.reports.createTopic({ actorId: input.actorId, fields, nameKey });
  }
}

/** Applies to the next generation; reports already generated keep their summary. */
export class UpdateReportTopicUseCase extends BaseUseCase<{ actorId: string; id: string; fields: ReportTopicFields }, void> {
  constructor(private readonly reports: ISupervisionReportRepository) {
    super();
  }

  async run(input: { actorId: string; id: string; fields: ReportTopicFields }): Promise<void> {
    const current = await this.reports.topicById(input.id);
    if (!current) throw new SupervisionReportTopicNotFoundError();
    const fields = normalizeReportTopicFields(input.fields);
    const nameKey = languageKey(fields.name);
    if (await this.reports.topicNameTaken(nameKey, input.id)) throw new SupervisionReportTopicNameTakenError();
    const changed = TOPIC_FIELDS.filter((k) => JSON.stringify(current[k]) !== JSON.stringify(fields[k]));
    if (changed.length === 0) return;
    await this.reports.updateTopic({ actorId: input.actorId, id: input.id, fields, nameKey, changed });
  }
}

export class RetireReportTopicUseCase extends BaseUseCase<{ actorId: string; id: string }, void> {
  constructor(private readonly reports: ISupervisionReportRepository) {
    super();
  }

  async run(input: { actorId: string; id: string }): Promise<void> {
    if (!(await this.reports.topicById(input.id))) throw new SupervisionReportTopicNotFoundError();
    if ((await this.reports.liveTopicCount()) <= 1) throw new SupervisionReportTopicLastError();
    await this.reports.retireTopic({ actorId: input.actorId, id: input.id });
  }
}
