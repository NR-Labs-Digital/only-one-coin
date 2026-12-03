import type { StoredReport } from "@ooc/domain";
import type { OutboxAttachmentRef } from "@/infra/persistence/notification/DrizzleOutboxRepository.js";
import type { OutboxAttachmentResolver } from "@/workers/deliverOutboxEmail.js";
import type { SupervisionReportPdf } from "./SupervisionReportPdf.js";

/**
 * The teacher report's PDF for the e-mail that sends it (OOC-177): the frozen
 * version the outbox row names, rendered now and never stored. One render at a
 * time: the send worker runs several jobs at once on a 512 MB VM, and a lot
 * of reports would otherwise start that many WeasyPrint processes together.
 */
export class SupervisionReportAttachmentResolver implements OutboxAttachmentResolver {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly reports: { reportById(id: string): Promise<StoredReport | null> },
    private readonly pdf: SupervisionReportPdf,
  ) {}

  async resolve(ref: OutboxAttachmentRef): Promise<{ fileName: string; content: Uint8Array } | null> {
    if (ref.kind !== "supervision_report" || !ref.reportId) return null;
    const report = await this.reports.reportById(ref.reportId);
    if (!report) return null;

    const turn = this.queue.then(() => this.pdf.render(report.data));
    this.queue = turn.catch(() => undefined);
    const { pdf, fileName } = await turn;
    return { fileName, content: pdf };
  }
}
