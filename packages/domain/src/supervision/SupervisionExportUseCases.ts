import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import type { IncidentRecord } from "./Incident.js";
import type { ISupervisionIncidentRepository } from "./ports/ISupervisionIncidentRepository.js";
import type { ISupervisionReportRepository, MonthReportSend } from "./ports/ISupervisionReportRepository.js";
import type { ISupervisionRepository } from "./ports/ISupervisionRepository.js";
import type { SupervisionRecord } from "./Supervision.js";
import type { GetRiskMonthUseCase, RiskMonthView } from "./SupervisionRiskUseCases.js";

/**
 * The supervision module as files (OOC-179): coordination takes the history,
 * the incidents, the report sends and the month's pyramid out as CSV, the
 * same rows the screen lists under the same filters — every page.
 *
 * Data leaving in bulk is written to the audit log before the first row
 * leaves (`supervision.exported`, the view, its filters and how many rows),
 * like the student directory (OOC-121): a download cut halfway still
 * happened. The filters are ids and months, never typed text.
 *
 * Who may export, and which view, is the route's: `supervision.export` and
 * the permission that reads that view. The scope is always everyone's — the
 * export is coordination's tool, not the supervisor's own history.
 */

export const SUPERVISION_EXPORT_VIEWS = ["supervisions", "incidents", "report_sends", "risk"] as const;
export type SupervisionExportView = (typeof SUPERVISION_EXPORT_VIEWS)[number];

/** Rows per round trip of a paged export. */
export const SUPERVISION_EXPORT_PAGE_SIZE = 500;

export interface ISupervisionExportLog {
  /** One `supervision.exported` entry: the view, its filters (ids and months only) and the row count. */
  record(input: {
    actorId: string;
    view: SupervisionExportView;
    filters: Record<string, string>;
    rowCount: number;
  }): Promise<void>;
}

export interface SupervisionExport<T> {
  rowCount: number;
  /** Batches in the screen's order; the audit entry is already written. */
  batches: AsyncGenerator<T[]>;
}

/** Undefined filters are left out of the entry. */
function definedFilters(filters: Record<string, string | undefined>): Record<string, string> {
  return Object.fromEntries(Object.entries(filters).filter((entry): entry is [string, string] => entry[1] !== undefined));
}

/**
 * Walks a paged list: the first page gives the total, the entry is written,
 * then the pages follow. A page that comes back empty ends the walk — a row
 * retired mid-export shifts the pages, and the export says what it found.
 */
async function pagedExport<T>(
  fetchPage: (page: number) => Promise<{ items: T[]; total: number }>,
  audit: (rowCount: number) => Promise<void>,
): Promise<SupervisionExport<T>> {
  const first = await fetchPage(1);
  await audit(first.total);

  async function* batches(): AsyncGenerator<T[]> {
    if (first.items.length === 0) return;
    yield first.items;
    let seen = first.items.length;
    for (let page = 2; seen < first.total; page += 1) {
      const next = await fetchPage(page);
      if (next.items.length === 0) return;
      seen += next.items.length;
      yield next.items;
    }
  }

  return { rowCount: first.total, batches: batches() };
}

async function* once<T>(rows: T[]): AsyncGenerator<T[]> {
  if (rows.length > 0) yield rows;
}

export interface SupervisionExportFilters {
  month?: string;
  teacherId?: string;
  supervisorUserId?: string;
}

/** Everyone's supervisions, newest class day first — the history's *Todas*. */
export class ExportSupervisionsUseCase extends BaseUseCase<
  { actorId: string; filters: SupervisionExportFilters },
  SupervisionExport<SupervisionRecord>
> {
  constructor(
    private readonly supervisions: ISupervisionRepository,
    private readonly log: ISupervisionExportLog,
  ) {
    super();
  }

  run(input: { actorId: string; filters: SupervisionExportFilters }): Promise<SupervisionExport<SupervisionRecord>> {
    const { month, teacherId, supervisorUserId } = input.filters;
    return pagedExport(
      (page) =>
        this.supervisions.list({
          supervisorUserId: supervisorUserId ?? null,
          ...(month === undefined ? {} : { month }),
          ...(teacherId === undefined ? {} : { teacherId }),
          page,
          pageSize: SUPERVISION_EXPORT_PAGE_SIZE,
        }),
      (rowCount) =>
        this.log.record({
          actorId: input.actorId,
          view: "supervisions",
          filters: definedFilters({ month, teacherId, supervisorUserId }),
          rowCount,
        }),
    );
  }
}

export interface IncidentExportFilters {
  month?: string;
  teacherId?: string;
  typeId?: string;
  recordedByUserId?: string;
}

/** Everyone's incidents, in the list's order. */
export class ExportIncidentsUseCase extends BaseUseCase<
  { actorId: string; filters: IncidentExportFilters },
  SupervisionExport<IncidentRecord>
> {
  constructor(
    private readonly incidents: ISupervisionIncidentRepository,
    private readonly log: ISupervisionExportLog,
  ) {
    super();
  }

  run(input: { actorId: string; filters: IncidentExportFilters }): Promise<SupervisionExport<IncidentRecord>> {
    const { month, teacherId, typeId, recordedByUserId } = input.filters;
    return pagedExport(
      (page) =>
        this.incidents.list({
          recordedByUserId: recordedByUserId ?? null,
          ...(month === undefined ? {} : { month }),
          ...(teacherId === undefined ? {} : { teacherId }),
          ...(typeId === undefined ? {} : { typeId }),
          page,
          pageSize: SUPERVISION_EXPORT_PAGE_SIZE,
        }),
      (rowCount) =>
        this.log.record({
          actorId: input.actorId,
          view: "incidents",
          filters: definedFilters({ month, teacherId, typeId, recordedByUserId }),
          rowCount,
        }),
    );
  }
}

/** A send attempt with its teacher's name — never the address it went to. */
export type ReportSendExportRow = Omit<MonthReportSend, "recipient"> & { teacherName: string };

/**
 * Every send attempt of the month's reports (OOC-177): the log the *Envío*
 * column summarizes, by teacher, then version and attempt. The address stays
 * out, as on the screen.
 */
export class ExportReportSendsUseCase extends BaseUseCase<
  { actorId: string; month: string },
  SupervisionExport<ReportSendExportRow>
> {
  constructor(
    private readonly reports: ISupervisionReportRepository,
    private readonly log: ISupervisionExportLog,
  ) {
    super();
  }

  async run(input: { actorId: string; month: string }): Promise<SupervisionExport<ReportSendExportRow>> {
    const sends = await this.reports.monthSends(input.month);
    const teachers = await this.reports.teachers([...new Set(sends.map((send) => send.teacherId))]);
    const names = new Map(teachers.map((teacher) => [teacher.teacherId, teacher.teacherName]));

    const rows = sends
      .map(({ recipient: _recipient, ...send }) => ({ ...send, teacherName: names.get(send.teacherId) ?? "" }))
      .sort(
        (a, b) =>
          a.teacherName.localeCompare(b.teacherName, "es") ||
          a.version - b.version ||
          a.attempt - b.attempt ||
          a.sentAt.getTime() - b.sentAt.getTime(),
      );

    await this.log.record({ actorId: input.actorId, view: "report_sends", filters: { month: input.month }, rowCount: rows.length });
    return { rowCount: rows.length, batches: once(rows) };
  }
}

/** The month's pyramid as the screen shows it, one row per teacher (OOC-214). */
export class ExportRiskMonthUseCase extends BaseUseCase<
  { actorId: string; month?: string },
  { view: RiskMonthView; rowCount: number; batches: AsyncGenerator<RiskMonthView["rows"]> }
> {
  constructor(
    private readonly month: GetRiskMonthUseCase,
    private readonly log: ISupervisionExportLog,
  ) {
    super();
  }

  async run(input: {
    actorId: string;
    month?: string;
  }): Promise<{ view: RiskMonthView; rowCount: number; batches: AsyncGenerator<RiskMonthView["rows"]> }> {
    // The month's own checks (format, not after the current one) are the pyramid's.
    const view = await this.month.run(input.month === undefined ? {} : { month: input.month });
    await this.log.record({ actorId: input.actorId, view: "risk", filters: { month: view.month }, rowCount: view.rows.length });
    return { view, rowCount: view.rows.length, batches: once(view.rows) };
  }
}
