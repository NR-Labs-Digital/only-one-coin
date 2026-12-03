import {
  type AuthenticatedUser,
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
import { RATE_LIMITS } from "@/shared/http/rateLimit.js";

/**
 * The monthly teacher reports (OOC-174). Listing, generating, remaking and
 * downloading is `supervision.reports`; the topics that build the summary
 * are read with it and edited with `supervision.configure`; sending them by
 * e-mail is `supervision.reports_send` (OOC-177). The month is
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
  /** On the board; a teacher who left still gets the report (OOC-177). */
  active: z.boolean(),
  /** The file has a personal e-mail — never the address itself. */
  hasPersonalEmail: z.boolean(),
  send: z.object({
    /** The newest attempt of the month, whatever version or address. ISO 8601, UTC. */
    last: z
      .object({
        version: z.number().int(),
        attempt: z.number().int(),
        sentAt: z.string().datetime(),
        sentByName: z.string().nullable(),
        delivery: z.enum(["queued", "sent", "delivered", "bounced", "blocked", "failed"]),
      })
      .nullable(),
    /** `last` is of the current version and the file's current address. */
    sameAsCurrent: z.boolean(),
    /** The current version never went to the current address: the lot sends it. */
    neverSentCurrent: z.boolean(),
    /** The newest attempt of that pair did not arrive: Reenviar. */
    canRetry: z.boolean(),
  }),
});

const holds = (user: AuthenticatedUser, permission: "supervision.reports_send") =>
  container.identity.staffAccess.permissionsOf(user).has(permission);

export const listSupervisionReportsRoute = RouteBuilder.get("/supervision/reports")
  .docs({
    tags: ["Supervision"],
    summary: "The month's teachers with qualified supervisions or a report, and whether the month can be generated",
    description: "422 `supervision_report.month_invalid` for a month after the current one in Lima.",
  })
  .can("supervision.reports")
  .query(z.object({ month: MonthSchema }))
  .response(
    200,
    z.object({
      month: z.string(),
      canGenerate: z.boolean(),
      rows: z.array(RowSchema),
      /** The session may send them (`supervision.reports_send`). */
      canSend: z.boolean(),
    }),
  )
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const view = await container.useCases.supervision.reports.list.run({ month: request.query.month });
    reply.status(200).send({
      ...view,
      rows: view.rows.map(({ send, ...row }) => ({
        ...row,
        report: row.report ? { ...row.report, createdAt: row.report.createdAt.toISOString() } : null,
        send: {
          // Never the recipient: the screen does not need the address.
          last: send.last
            ? {
                version: send.last.version,
                attempt: send.last.attempt,
                sentAt: send.last.sentAt.toISOString(),
                sentByName: send.last.sentByName,
                delivery: send.last.delivery,
              }
            : null,
          sameAsCurrent: send.sameAsCurrent,
          neverSentCurrent: send.neverSentCurrent,
          canRetry: send.canRetry,
        },
      })),
      canSend: holds(request.currentUser!, "supervision.reports_send"),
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

// Sending (OOC-177) -------------------------------------------------------------

export const sendSupervisionReportsRoute = RouteBuilder.post("/supervision/reports/send")
  .docs({
    tags: ["Supervision"],
    summary: "E-mail every teacher's current report of the month, PDF attached, where that version never went to that address",
    description:
      "Teachers without a personal e-mail are counted, not sent; bounced sends are retried one by one, never here. 422 `supervision_report.month_open` / `.month_invalid`.",
  })
  .can("supervision.reports_send")
  .body(z.object({ month: MonthSchema }))
  .response(200, z.object({ sent: z.number().int(), withoutEmail: z.number().int(), stale: z.number().int() }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const result = await container.useCases.supervision.reports.send.run({ actorId: request.currentUser!.id, month: request.body.month });
    reply.status(200).send(result);
  });

export const sendSupervisionReportRoute = RouteBuilder.post("/supervision/reports/:teacherId/:month/send")
  .docs({
    tags: ["Supervision"],
    summary: "E-mail one teacher's current report: a first send, or the next attempt of one that did not arrive",
    description:
      "404 `supervision_report.not_found`; 409 `supervision_report.already_sent`; 422 `supervision_report.teacher_without_email` / `.month_open`.",
  })
  .can("supervision.reports_send")
  .params(TeacherMonthParamsSchema)
  .response(200, z.object({ attempt: z.number().int() }))
  .response(404, ErrorResponseSchema)
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const result = await container.useCases.supervision.reports.sendOne.run({
      actorId: request.currentUser!.id,
      teacherId: request.params.teacherId,
      month: request.params.month,
    });
    reply.status(200).send(result);
  });

export const sendSupervisionReportProofRoute = RouteBuilder.post("/supervision/reports/proof")
  .docs({
    tags: ["Supervision"],
    summary: "E-mail the month's first three reports to the session's own address, marked as a proof",
    description: "Recorded as no send. 404 `supervision_report.not_found` when the month has no report; 422 `.month_open`.",
  })
  .can("supervision.reports_send")
  .rateLimit(RATE_LIMITS.staff, RATE_LIMITS.supervisionReportProof)
  .body(z.object({ month: MonthSchema }))
  .response(202, z.object({ sent: z.number().int() }))
  .response(404, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const result = await container.useCases.supervision.reports.sendProof.run({
      actorId: request.currentUser!.id,
      actorEmail: request.currentUser!.email,
      month: request.body.month,
    });
    reply.status(202).send(result);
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
