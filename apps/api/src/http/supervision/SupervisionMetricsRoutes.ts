import {
  MAX_MONTH_ANALYSIS_LENGTH,
  RISK_MONTH,
  WeeklySlotSchema,
  type MetricsSupervisionLine,
  type MonthAnalysisView,
} from "@ooc/domain";
import { z } from "zod";
import { container } from "@/container.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";

/**
 * The supervision metrics panel (OOC-175). The month's numbers, a
 * supervisor's list and the analysis are `supervision.metrics`; the
 * session's own counts are `supervision.record_own` and never carry a rating;
 * editing the analysis is `supervision.edit_all`; the institutional
 * percentage is read with `supervision.metrics` and changed with
 * `supervision.configure`. The month is `YYYY-MM`; whether it may be read
 * (not after the current one in Lima, the previous one by default) is the
 * use case's.
 */

const MonthSchema = z.string().regex(RISK_MONTH);
const MonthQuerySchema = z.object({ month: MonthSchema.optional() });
const MonthParamsSchema = z.object({ month: MonthSchema });
const SupervisorParamsSchema = z.object({ userId: z.string().min(1).max(200) });

const TotalsSchema = z.object({
  supervisions: z.number().int(),
  teachers: z.number().int(),
  scoreSum: z.number().int(),
  scoreCount: z.number().int(),
});

const MetricsMonthSchema = z.object({
  month: z.string(),
  /** `risk_score_threshold` in force: a rating at or below it is a weak point. */
  scoreThreshold: z.number().int(),
  institutionalPercent: z.number().int(),
  current: TotalsSchema,
  previous: TotalsSchema.extend({ month: z.string() }),
  /** Labels are the client's Spanish text: data. */
  groups: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      criteria: z.array(z.object({ key: z.string(), label: z.string(), scoreSum: z.number().int(), scoreCount: z.number().int() })),
    }),
  ),
  modules: z.array(z.object({ module: z.number().int().nullable(), fullCourse: z.boolean(), count: z.number().int() })),
  supervisors: z.array(
    z.object({ userId: z.string(), name: z.string().nullable(), total: z.number().int(), withFeedback: z.number().int() }),
  ),
  trend: z.object({
    /** Twelve, oldest first; the last is `month`. */
    months: z.array(z.string()),
    supervisors: z.array(
      z.object({
        userId: z.string(),
        name: z.string().nullable(),
        totals: z.array(z.number().int()),
        withFeedback: z.array(z.number().int()),
      }),
    ),
  }),
  weaknesses: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      groupKey: z.string(),
      groupLabel: z.string(),
      supervisions: z.number().int(),
      teachers: z.number().int(),
      institutional: z.boolean(),
    }),
  ),
  strengths: z.array(z.object({ teacherId: z.string(), teacherName: z.string(), supervisions: z.number().int() })),
});

const SupervisionLineSchema = z.object({
  id: z.string().uuid(),
  /** `YYYY-MM-DD`, the class day in Lima. */
  sessionDate: z.string(),
  teacherName: z.string(),
  module: z.number().int().nullable(),
  fullCourse: z.boolean(),
  slots: z.array(WeeklySlotSchema),
  hasFeedback: z.boolean(),
});

const MyMetricsSchema = z.object({
  month: z.string(),
  total: z.number().int(),
  withFeedback: z.number().int(),
  trend: z.object({ months: z.array(z.string()), totals: z.array(z.number().int()), withFeedback: z.array(z.number().int()) }),
  items: z.array(SupervisionLineSchema),
});

/** Null or text; trimming, blank → null and the 5000 limit are the domain's (422). */
const AnalysisTextSchema = z.string().max(MAX_MONTH_ANALYSIS_LENGTH * 2).nullable();
const AnalysisBodySchema = z.object({
  mainMessage: AnalysisTextSchema,
  conclusions: AnalysisTextSchema,
  problems: AnalysisTextSchema,
  actions: AnalysisTextSchema,
  decisions: AnalysisTextSchema,
});

const MonthAnalysisSchema = z.object({
  month: z.string(),
  mainMessage: z.string().nullable(),
  conclusions: z.string().nullable(),
  problems: z.string().nullable(),
  actions: z.string().nullable(),
  decisions: z.string().nullable(),
  /** ISO 8601, UTC; null while nobody wrote the month. */
  updatedAt: z.string().datetime().nullable(),
  updatedByName: z.string().nullable(),
});

/** Range is the domain's (422); here only the shape. */
const SettingsSchema = z.object({ institutionalPercent: z.number() });

const serializeLine = (line: MetricsSupervisionLine): z.infer<typeof SupervisionLineSchema> => line;

function serializeAnalysis(view: MonthAnalysisView): z.infer<typeof MonthAnalysisSchema> {
  return { ...view, updatedAt: view.updatedAt ? view.updatedAt.toISOString() : null };
}

const monthInput = (month: string | undefined) => (month === undefined ? {} : { month });

export const getMetricsMonthRoute = RouteBuilder.get("/supervision/metrics")
  .docs({
    tags: ["Supervision"],
    summary: "The supervision metrics of a month; the previous month in Lima when none is given",
    description:
      "Totals (with the previous month's), criteria averages by group as sum and count, modules, supervisors with the 12-month trend, weak points and strengths. 422 `supervision.metrics_month_invalid` for a month after the current one.",
  })
  .can("supervision.metrics")
  .query(MonthQuerySchema)
  .response(200, MetricsMonthSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const view = await container.useCases.supervision.metrics.month.run(monthInput(request.query.month));
    reply.status(200).send(view);
  });

export const listSupervisorSupervisionsRoute = RouteBuilder.get("/supervision/metrics/supervisors/:userId/supervisions")
  .docs({
    tags: ["Supervision"],
    summary: "A supervisor's supervisions of a month by class day: teacher, module, schedule and whether it has written feedback",
  })
  .can("supervision.metrics")
  .params(SupervisorParamsSchema)
  .query(MonthQuerySchema)
  .response(200, z.object({ items: z.array(SupervisionLineSchema) }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const items = await container.useCases.supervision.metrics.supervisor.run({
      supervisorUserId: request.params.userId,
      ...monthInput(request.query.month),
    });
    reply.status(200).send({ items: items.map(serializeLine) });
  });

export const getMyMetricsRoute = RouteBuilder.get("/supervision/metrics/mine")
  .docs({
    tags: ["Supervision"],
    summary: "The session's own counts of a month: total, with written feedback, the 12-month trend and the list — never a rating",
  })
  .can("supervision.record_own")
  .query(MonthQuerySchema)
  .response(200, MyMetricsSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const view = await container.useCases.supervision.metrics.mine.run({
      actorId: request.currentUser!.id,
      ...monthInput(request.query.month),
    });
    reply.status(200).send({ ...view, items: view.items.map(serializeLine) });
  });

export const getMonthAnalysisRoute = RouteBuilder.get("/supervision/metrics/analysis")
  .docs({ tags: ["Supervision"], summary: "The coordination's analysis of a month: five texts (null when empty), who wrote it and when" })
  .can("supervision.metrics")
  .query(MonthQuerySchema)
  .response(200, MonthAnalysisSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const view = await container.useCases.supervision.metrics.analysis.run(monthInput(request.query.month));
    reply.status(200).send(serializeAnalysis(view));
  });

export const updateMonthAnalysisRoute = RouteBuilder.put("/supervision/metrics/analysis/:month")
  .docs({
    tags: ["Supervision"],
    summary: "Replace the month's analysis; blank text is stored as null",
    description:
      "422 `supervision.metrics_analysis_invalid` (with `path`) for a text over 5000 characters, or `supervision.metrics_month_invalid`.",
  })
  .can("supervision.edit_all")
  .params(MonthParamsSchema)
  .body(AnalysisBodySchema)
  .response(200, MonthAnalysisSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const view = await container.useCases.supervision.metrics.updateAnalysis.run({
      actorId: request.currentUser!.id,
      month: request.params.month,
      fields: request.body,
    });
    reply.status(200).send(serializeAnalysis(view));
  });

export const getMetricsSettingsRoute = RouteBuilder.get("/supervision/metrics/settings")
  .docs({ tags: ["Supervision"], summary: "The percentage of supervised teachers that makes a weak point institutional" })
  .can("supervision.metrics")
  .response(200, SettingsSchema)
  .handler(async (_request, reply) => {
    reply.status(200).send(await container.useCases.supervision.metrics.settings.run());
  });

export const updateMetricsSettingsRoute = RouteBuilder.put("/supervision/metrics/settings")
  .docs({
    tags: ["Supervision"],
    summary: "Change the institutional percentage",
    description: "422 `supervision.metrics_settings_invalid` (with `path`) outside 1–100 or not a whole number.",
  })
  .can("supervision.configure")
  .body(SettingsSchema)
  .response(200, SettingsSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const settings = await container.useCases.supervision.metrics.updateSettings.run({
      actorId: request.currentUser!.id,
      institutionalPercent: request.body.institutionalPercent,
    });
    reply.status(200).send(settings);
  });
