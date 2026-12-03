import { languageKey } from "../catalog/courseLanguage.js";
import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import type { ITeacherRepository } from "../teacher/TeacherRepository.js";
import { ownTeacherId } from "../teaching/teachingScope.js";
import {
  SupervisionReportAlreadySentError,
  SupervisionReportTeacherWithoutEmailError,
  SupervisionReportEmptyError,
  SupervisionReportMonthInvalidError,
  SupervisionReportMonthOpenError,
  SupervisionReportNotFoundError,
  SupervisionReportTopicLastError,
  SupervisionReportTopicNameTakenError,
  SupervisionReportTopicNotFoundError,
} from "./errors.js";
import type {
  ISupervisionReportRepository,
  MonthReportSend,
  ReportTeacher,
  ReportTeacherContact,
  SentReport,
  StoredReport,
} from "./ports/ISupervisionReportRepository.js";
import { reportSendStateOf, type ReportSendState } from "./report/reportSends.js";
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
  /** On the board (OOC-177): a teacher who left still gets the report, flagged. */
  active: boolean;
  /** The file has a personal e-mail to send the report to — never the address itself. */
  hasPersonalEmail: boolean;
  /** Where the report's e-mail stands (OOC-177). */
  send: ReportSendState;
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
    const [teachers, contacts, sends] = await Promise.all([
      this.reports.teachers(ids),
      this.reports.teacherContacts(ids),
      this.reports.monthSends(input.month),
    ]);
    const contactOf = new Map(contacts.map((c) => [c.teacherId, c]));
    const rows = teachers.map((t): SupervisionReportRow => {
      const qualified = byTeacher.get(t.teacherId) ?? [];
      const report = reportOf.get(t.teacherId);
      const contact = contactOf.get(t.teacherId);
      return {
        teacherId: t.teacherId,
        teacherName: t.teacherName,
        qualified: qualified.length,
        report: report ? { version: report.version, createdAt: report.createdAt, createdByName: report.createdByName } : null,
        stale: report ? report.inputKey !== reportInputKey(qualified) : false,
        active: contact?.active ?? false,
        hasPersonalEmail: Boolean(contact?.personalEmail?.trim()),
        send: sendStateOf(sends, t.teacherId, report, contact),
      };
    });
    rows.sort((a, b) => a.teacherName.localeCompare(b.teacherName, "es"));
    return { month: input.month, canGenerate: input.month < limaMonth(now), rows };
  }
}

function sendStateOf(
  sends: MonthReportSend[],
  teacherId: string,
  report: StoredReport | undefined | null,
  contact: ReportTeacherContact | undefined,
): ReportSendState {
  return reportSendStateOf(
    sends.filter((s) => s.teacherId === teacherId),
    report ? { reportId: report.id, email: contact?.personalEmail ?? null } : null,
  );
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

// The teacher's portal (OOC-178) ------------------------------------------------

/**
 * The reports that went out to the signed-in teacher: per month, the newest
 * version with a send. The teacher comes from the session's own file; an
 * account with no file sees nothing, and nothing is read for it.
 */
export class ListOwnSupervisionReportsUseCase extends BaseUseCase<{ userId: string }, SentReport[]> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly teachers: ITeacherRepository,
  ) {
    super();
  }

  async run(input: { userId: string }): Promise<SentReport[]> {
    const teacherId = await ownTeacherId(this.teachers, input.userId);
    if (teacherId === null) return [];
    return this.reports.sentReportsOf(teacherId);
  }
}

/**
 * One of those versions, for the PDF. Another teacher's version, one never
 * sent and an unknown id are the same not-found; every download is audited.
 */
export class GetOwnSupervisionReportUseCase extends BaseUseCase<{ userId: string; reportId: string }, StoredReport> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly teachers: ITeacherRepository,
  ) {
    super();
  }

  async run(input: { userId: string; reportId: string }): Promise<StoredReport> {
    const teacherId = await ownTeacherId(this.teachers, input.userId);
    if (teacherId === null) throw new SupervisionReportNotFoundError();
    const report = await this.reports.sentReportOf(teacherId, input.reportId);
    if (!report) throw new SupervisionReportNotFoundError();
    await this.reports.auditDownload({ actorId: input.userId, report });
    return report;
  }
}

// Sending (OOC-177) -------------------------------------------------------------

/** Reports go out only for a month that has ended in Lima, like generating them. */
function assertEndedMonth(month: string, now: Date): void {
  assertMonth(month, now);
  if (month >= limaMonth(now)) throw new SupervisionReportMonthOpenError();
}

/**
 * Every teacher's current report to the personal e-mail of the file, for the
 * pairs (version, address) never sent — a corrected report or a corrected
 * address goes again; a bounce is retried one by one, never by the lot. A
 * teacher off the board receives it too. Stale reports go as they are; the
 * answer counts them for the screen.
 */
export class SendSupervisionReportsUseCase extends BaseUseCase<
  { actorId: string; month: string },
  { sent: number; withoutEmail: number; stale: number }
> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; month: string }): Promise<{ sent: number; withoutEmail: number; stale: number }> {
    assertEndedMonth(input.month, this.now());
    const [latest, sends, byTeacher] = await Promise.all([
      this.reports.latestReports(input.month),
      this.reports.monthSends(input.month),
      qualifiedByTeacher(this.reports, input.month),
    ]);
    const contactOf = new Map((await this.reports.teacherContacts(latest.map((r) => r.teacherId))).map((c) => [c.teacherId, c]));
    let withoutEmail = 0;
    let stale = 0;
    const toSend: { report: StoredReport; recipient: string; attempt: number }[] = [];
    for (const report of latest) {
      const email = contactOf.get(report.teacherId)?.personalEmail?.trim();
      if (!email) {
        withoutEmail++;
        continue;
      }
      const state = sendStateOf(sends, report.teacherId, report, contactOf.get(report.teacherId));
      if (!state.neverSentCurrent) continue;
      if (report.inputKey !== reportInputKey(byTeacher.get(report.teacherId) ?? [])) stale++;
      toSend.push({ report, recipient: email, attempt: state.nextAttempt });
    }
    if (toSend.length === 0) return { sent: 0, withoutEmail, stale: 0 };
    const sent = await this.reports.recordSends({ actorId: input.actorId, month: input.month, sends: toSend, lot: true });
    return { sent, withoutEmail, stale };
  }
}

/** One teacher's current report: a pair never sent, or the next attempt of one that did not arrive. */
export class SendSupervisionReportUseCase extends BaseUseCase<{ actorId: string; teacherId: string; month: string }, { attempt: number }> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; teacherId: string; month: string }): Promise<{ attempt: number }> {
    assertEndedMonth(input.month, this.now());
    const report = await this.reports.latestReport(input.teacherId, input.month);
    if (!report) throw new SupervisionReportNotFoundError();
    const [[contact], sends] = await Promise.all([this.reports.teacherContacts([input.teacherId]), this.reports.monthSends(input.month)]);
    const email = contact?.personalEmail?.trim();
    if (!email) throw new SupervisionReportTeacherWithoutEmailError();
    const state = sendStateOf(sends, input.teacherId, report, contact);
    if (!state.neverSentCurrent && !state.canRetry) throw new SupervisionReportAlreadySentError();
    const written = await this.reports.recordSends({
      actorId: input.actorId,
      month: input.month,
      sends: [{ report, recipient: email, attempt: state.nextAttempt }],
      lot: false,
    });
    // Another click wrote this attempt first.
    if (written === 0) throw new SupervisionReportAlreadySentError();
    return { attempt: state.nextAttempt };
  }
}

/** How many reports a proof carries: the coordinator's check before the lot, as in the client's script. */
export const SUPERVISION_REPORT_PROOF_COUNT = 3;

/** The first reports of the month, by teacher name, to the session's own e-mail — recorded as no send. */
export class SendSupervisionReportProofUseCase extends BaseUseCase<
  { actorId: string; actorEmail: string; month: string },
  { sent: number }
> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; actorEmail: string; month: string }): Promise<{ sent: number }> {
    assertEndedMonth(input.month, this.now());
    const latest = await this.reports.latestReports(input.month);
    if (latest.length === 0) throw new SupervisionReportNotFoundError();
    const names = new Map((await this.reports.teachers(latest.map((r) => r.teacherId))).map((t) => [t.teacherId, t.teacherName]));
    const first = [...latest]
      .sort((a, b) => (names.get(a.teacherId) ?? "").localeCompare(names.get(b.teacherId) ?? "", "es"))
      .slice(0, SUPERVISION_REPORT_PROOF_COUNT);
    const sent = await this.reports.recordProof({ actorId: input.actorId, month: input.month, to: input.actorEmail, reports: first });
    return { sent };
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
