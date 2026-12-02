import {
  MAX_REPORT_TOPIC_KEYWORDS,
  MAX_REPORT_TOPIC_KEYWORD_LENGTH,
  MAX_REPORT_TOPIC_NAME_LENGTH,
  RISK_MONTH,
} from "@ooc/domain";
import { z } from "zod";
import { container } from "@/container.js";
import { contentDisposition } from "@/infra/storage/contentDisposition.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";

/**
 * The monthly teacher reports (OOC-174). Listing, generating, remaking and
 * downloading is `supervision.reports`; the topics that build the summary
 * are read with it and edited with `supervision.configure`. The month is
 * `YYYY-MM` (the month of the class); whether it may be read or generated
 * (not after the current one in Lima; generated only once ended) is the use
 * case's. No route answers the feedback text: only the PDF carries it.
 */

const MonthSchema = z.string().regex(RISK_MONTH);
const TeacherMonthParamsSchema = z.object({ teacherId: z.string().uuid(), month: MonthSchema });
const IdParamsSchema = z.object({ id: z.string().uuid() });

/** Lengths, keyword shape and ordering are the domain's (422); here only the shape, loosely bounded. */
const TopicBodySchema = z.object({
  name: z.string().max(MAX_REPORT_TOPIC_NAME_LENGTH * 2),
  keywords: z.array(z.string().max(MAX_REPORT_TOPIC_KEYWORD_LENGTH * 2)).max(MAX_REPORT_TOPIC_KEYWORDS * 2),
  position: z.number().int(),
});

const TopicSchema = TopicBodySchema.extend({ id: z.string().uuid() });

const RowSchema = z.object({
  teacherId: z.string().uuid(),
  teacherName: z.string(),
  /** Supervisions that would make a card today. */
  qualified: z.number().int(),
  /** The current version; null before the month is generated. ISO 8601, UTC. */
  report: z.object({ version: z.number().int(), createdAt: z.string().datetime(), createdByName: z.string().nullable() }).nullable(),
  /** The report was built from other supervisions than today's: remake it. */
  stale: z.boolean(),
});

export const listSupervisionReportsRoute = RouteBuilder.get("/supervision/reports")
  .docs({
    tags: ["Supervision"],
    summary: "The month's teachers with qualified supervisions or a report, and whether the month can be generated",
    description: "422 `supervision_report.month_invalid` for a month after the current one in Lima.",
  })
  .can("supervision.reports")
  .query(z.object({ month: MonthSchema }))
  .response(200, z.object({ month: z.string(), canGenerate: z.boolean(), rows: z.array(RowSchema) }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const view = await container.useCases.supervision.reports.list.run({ month: request.query.month });
    reply.status(200).send({
      ...view,
      rows: view.rows.map((row) => ({
        ...row,
        report: row.report ? { ...row.report, createdAt: row.report.createdAt.toISOString() } : null,
      })),
    });
  });

export const generateSupervisionReportsRoute = RouteBuilder.post("/supervision/reports/generate")
  .docs({
    tags: ["Supervision"],
    summary: "Freeze version 1 for every teacher of the month without a report; the others stay as they are",
    description: "422 `supervision_report.month_open` while the month has not ended in Lima, or `.month_invalid`.",
  })
  .can("supervision.reports")
  .body(z.object({ month: MonthSchema }))
  .response(200, z.object({ created: z.number().int() }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const result = await container.useCases.supervision.reports.generate.run({
      actorId: request.currentUser!.id,
      month: request.body.month,
    });
    reply.status(200).send(result);
  });

export const regenerateSupervisionReportRoute = RouteBuilder.post("/supervision/reports/:teacherId/:month/regenerate")
  .docs({
    tags: ["Supervision"],
    summary: "Freeze the next version of one teacher's report from today's supervisions",
    description: "404 `supervision_report.not_found` when the month was not generated for the teacher; 422 `supervision_report.empty` when no supervision qualifies any more.",
  })
  .can("supervision.reports")
  .params(TeacherMonthParamsSchema)
  .response(200, z.object({ version: z.number().int(), createdAt: z.string().datetime() }))
  .response(404, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const report = await container.useCases.supervision.reports.regenerate.run({
      actorId: request.currentUser!.id,
      teacherId: request.params.teacherId,
      month: request.params.month,
    });
    reply.status(200).send({ version: report.version, createdAt: report.createdAt.toISOString() });
  });

export const downloadSupervisionReportRoute = RouteBuilder.get("/supervision/reports/:teacherId/:month/pdf")
  .docs({
    tags: ["Supervision"],
    summary: "The PDF of the current version, built from the frozen data; every download is audited",
    description: "404 `supervision_report.not_found`; 503 `document.render_unavailable` when the renderer is down.",
  })
  .can("supervision.reports")
  .params(TeacherMonthParamsSchema)
  .response(404, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .response(503, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const report = await container.useCases.supervision.reports.get.run({
      actorId: request.currentUser!.id,
      teacherId: request.params.teacherId,
      month: request.params.month,
    });
    const { pdf, fileName } = await container.documents.supervisionReports.render(report.data);
    reply
      .status(200)
      .header("Content-Type", "application/pdf")
      .header("Content-Disposition", contentDisposition(fileName, fileName))
      .header("Cache-Control", "no-store")
      .send(Buffer.from(pdf));
  });

// Topics -----------------------------------------------------------------------

export const listReportTopicsRoute = RouteBuilder.get("/supervision/report-topics")
  .docs({ tags: ["Supervision"], summary: "The live report topics, in order" })
  .can("supervision.reports")
  .response(200, z.object({ items: z.array(TopicSchema) }))
  .handler(async (_request, reply) => {
    reply.status(200).send({ items: await container.useCases.supervision.reports.topics.run() });
  });

export const createReportTopicRoute = RouteBuilder.post("/supervision/report-topics")
  .docs({
    tags: ["Supervision"],
    summary: "Create a report topic; it applies to reports generated from now on",
    description: "409 `supervision_report_topic.name_taken`; 422 `supervision_report_topic.field_invalid`.",
  })
  .can("supervision.configure")
  .body(TopicBodySchema)
  .response(200, z.object({ id: z.string().uuid() }))
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const created = await container.useCases.supervision.reports.createTopic.run({
      actorId: request.currentUser!.id,
      fields: request.body,
    });
    reply.status(200).send(created);
  });

export const updateReportTopicRoute = RouteBuilder.put("/supervision/report-topics/:id")
  .docs({
    tags: ["Supervision"],
    summary: "Change a report topic; frozen reports keep what they printed",
    description: "404 `supervision_report_topic.not_found`; 409 `.name_taken`; 422 `.field_invalid`.",
  })
  .can("supervision.configure")
  .params(IdParamsSchema)
  .body(TopicBodySchema)
  .response(204, z.void())
  .response(404, ErrorResponseSchema)
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    await container.useCases.supervision.reports.updateTopic.run({
      actorId: request.currentUser!.id,
      id: request.params.id,
      fields: request.body,
    });
    reply.status(204).send();
  });

export const retireReportTopicRoute = RouteBuilder.delete("/supervision/report-topics/:id")
  .docs({
    tags: ["Supervision"],
    summary: "Retire a report topic",
    description: "404 `supervision_report_topic.not_found`; 409 `supervision_report_topic.last` for the last live topic.",
  })
  .can("supervision.configure")
  .params(IdParamsSchema)
  .response(204, z.void())
  .response(404, ErrorResponseSchema)
  .response(409, ErrorResponseSchema)
  .handler(async (request, reply) => {
    await container.useCases.supervision.reports.retireTopic.run({ actorId: request.currentUser!.id, id: request.params.id });
    reply.status(204).send();
  });
