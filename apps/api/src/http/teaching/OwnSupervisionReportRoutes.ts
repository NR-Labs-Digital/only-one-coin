import { z } from "zod";
import { container } from "@/container.js";
import { contentDisposition } from "@/infra/storage/contentDisposition.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";

/**
 * The teacher's monthly supervision reports on the portal (OOC-178): only the
 * versions that went out to them, per month the newest one sent. Scoped by
 * the session's own teacher file in the usecase; the list carries no grade,
 * level, incident, supervisor or recipient — only what names the PDF.
 */

const SentReportSchema = z.object({
  id: z.string().uuid(),
  /** `YYYY-MM`, the month of the classes. */
  month: z.string(),
  version: z.number().int(),
  /** ISO 8601, UTC — the first send of this version. */
  sentAt: z.string().datetime(),
});

const ReportParamsSchema = z.object({ reportId: z.string().uuid() });

export const listOwnSupervisionReportsRoute = RouteBuilder.get("/teaching/supervision-reports")
  .docs({
    tags: ["Teaching"],
    summary: "The signed-in teacher's sent supervision reports",
    description: "Per month, the newest version with a send. A teacher with no file gets an empty list.",
  })
  .can("teaching.own_feedback")
  .response(200, z.object({ items: z.array(SentReportSchema) }))
  .handler(async (request, reply) => {
    const items = await container.useCases.supervision.reports.listOwn.run({ userId: request.currentUser!.id });
    reply.status(200).send({
      items: items.map((item) => ({ id: item.id, month: item.month, version: item.version, sentAt: item.sentAt.toISOString() })),
    });
  });

export const downloadOwnSupervisionReportRoute = RouteBuilder.get("/teaching/supervision-reports/:reportId/pdf")
  .docs({
    tags: ["Teaching"],
    summary: "Download one of the signed-in teacher's sent supervision reports; every download is audited",
    description: "Another teacher's version, one never sent and an unknown id are the same 404. 503 when the renderer is down.",
  })
  .can("teaching.own_feedback")
  .params(ReportParamsSchema)
  .response(404, ErrorResponseSchema)
  .response(503, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const report = await container.useCases.supervision.reports.getOwn.run({
      userId: request.currentUser!.id,
      reportId: request.params.reportId,
    });
    const { pdf, fileName } = await container.documents.supervisionReports.render(report.data);
    reply
      .status(200)
      .header("Content-Type", "application/pdf")
      .header("Content-Disposition", contentDisposition(fileName, fileName))
      .header("Cache-Control", "no-store")
      .send(Buffer.from(pdf));
  });
