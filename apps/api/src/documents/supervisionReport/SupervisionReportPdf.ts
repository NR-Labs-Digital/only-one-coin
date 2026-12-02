import type { SupervisionReportData } from "@ooc/domain";
import { DocumentRenderUnavailableError } from "@/documents/DocumentPreviewService.js";
import { PdfRenderError, type IPdfRenderer } from "@/infra/pdf/WeasyPrintRenderer.js";
import { supervisionReportFileName, supervisionReportHtml } from "./supervisionReportHtml.js";

/**
 * The monthly teacher report's PDF (OOC-174): built at each download from the
 * frozen data, never stored. A renderer failure is a 503, like every
 * document of the engine.
 */
export class SupervisionReportPdf {
  constructor(private readonly renderer: IPdfRenderer) {}

  async render(data: SupervisionReportData): Promise<{ pdf: Uint8Array; fileName: string }> {
    try {
      const pdf = await this.renderer.render(supervisionReportHtml(data));
      return { pdf, fileName: supervisionReportFileName(data) };
    } catch (error) {
      if (error instanceof PdfRenderError) throw new DocumentRenderUnavailableError(error);
      throw error;
    }
  }
}
