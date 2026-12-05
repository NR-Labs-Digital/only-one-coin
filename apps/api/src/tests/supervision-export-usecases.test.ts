import {
  ExportReportSendsUseCase,
  ExportSupervisionsUseCase,
  SUPERVISION_EXPORT_PAGE_SIZE,
  type ISupervisionExportLog,
  type ISupervisionReportRepository,
  type ISupervisionRepository,
  type SupervisionRecord,
} from "@ooc/domain";
import { describe, expect, it, vi } from "vitest";

/** The supervision exports (OOC-179): the audit entry comes first, and every page follows. */

async function drain<T>(batches: AsyncGenerator<T[]>): Promise<T[]> {
  const rows: T[] = [];
  for await (const batch of batches) rows.push(...batch);
  return rows;
}

const record = (n: number) => ({ id: `s${n}` }) as unknown as SupervisionRecord;

describe("ExportSupervisionsUseCase", () => {
  it("writes the entry with the total before any row, then walks every page", async () => {
    const total = SUPERVISION_EXPORT_PAGE_SIZE + 3;
    const order: string[] = [];
    const list = vi.fn(async ({ page }: { page: number }) => {
      order.push(`page ${page}`);
      const start = (page - 1) * SUPERVISION_EXPORT_PAGE_SIZE;
      const count = Math.max(0, Math.min(SUPERVISION_EXPORT_PAGE_SIZE, total - start));
      return { items: Array.from({ length: count }, (_, i) => record(start + i)), total };
    });
    const log: ISupervisionExportLog = {
      record: vi.fn(async () => {
        order.push("audit");
      }),
    };
    const useCase = new ExportSupervisionsUseCase({ list } as unknown as ISupervisionRepository, log);

    const result = await useCase.run({ actorId: "u1", filters: { month: "2026-11", supervisorUserId: "s1" } });
    expect(result.rowCount).toBe(total);
    expect(log.record).toHaveBeenCalledWith({
      actorId: "u1",
      view: "supervisions",
      filters: { month: "2026-11", supervisorUserId: "s1" },
      rowCount: total,
    });
    expect(order).toEqual(["page 1", "audit"]);

    const rows = await drain(result.batches);
    expect(rows).toHaveLength(total);
    expect(order).toEqual(["page 1", "audit", "page 2"]);
    expect(list).toHaveBeenCalledWith({ supervisorUserId: "s1", month: "2026-11", page: 2, pageSize: SUPERVISION_EXPORT_PAGE_SIZE });
  });

  it("stops at a page that comes back empty, and writes the entry for an empty export too", async () => {
    const list = vi.fn(async ({ page }: { page: number }) => ({ items: page === 1 ? [record(1)] : [], total: 5 }));
    const log: ISupervisionExportLog = { record: vi.fn(async () => {}) };
    const result = await new ExportSupervisionsUseCase({ list } as unknown as ISupervisionRepository, log).run({
      actorId: "u1",
      filters: {},
    });
    expect(await drain(result.batches)).toHaveLength(1);
    expect(list).toHaveBeenCalledTimes(2);
    expect(log.record).toHaveBeenCalledWith(expect.objectContaining({ filters: {}, rowCount: 5 }));
  });
});

describe("ExportReportSendsUseCase", () => {
  it("names the teacher, leaves the address out and orders by teacher, version and attempt", async () => {
    const at = new Date("2026-12-02T15:00:00.000Z");
    const send = (teacherId: string, version: number, attempt: number) => ({
      reportId: `r-${teacherId}-${version}`,
      teacherId,
      version,
      attempt,
      recipient: "docente@example.com",
      sentAt: at,
      sentByName: "Sofía",
      delivery: "delivered" as const,
    });
    const reports = {
      monthSends: vi.fn(async () => [send("t2", 1, 1), send("t1", 2, 2), send("t1", 2, 1), send("t1", 1, 1)]),
      teachers: vi.fn(async () => [
        { teacherId: "t1", teacherName: "Ana", teacherFirstName: "Ana" },
        { teacherId: "t2", teacherName: "Beto", teacherFirstName: "Beto" },
      ]),
    } as unknown as ISupervisionReportRepository;
    const log: ISupervisionExportLog = { record: vi.fn(async () => {}) };

    const result = await new ExportReportSendsUseCase(reports, log).run({ actorId: "u1", month: "2026-11" });
    const rows = await drain(result.batches);
    expect(rows.map((row) => [row.teacherName, row.version, row.attempt])).toEqual([
      ["Ana", 1, 1],
      ["Ana", 2, 1],
      ["Ana", 2, 2],
      ["Beto", 1, 1],
    ]);
    for (const row of rows) expect(row).not.toHaveProperty("recipient");
    expect(log.record).toHaveBeenCalledWith({ actorId: "u1", view: "report_sends", filters: { month: "2026-11" }, rowCount: 4 });
  });
});
