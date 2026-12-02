import {
  MAX_RISK_REASON_LENGTH,
  RISK_LEVELS,
  RISK_MONTH,
  RISK_TRENDS,
  type RiskAdjustment,
  type RiskMonthView,
} from "@ooc/domain";
import { z } from "zod";
import { container } from "@/container.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";

/**
 * The monthly risk pyramid (OOC-214). Reading the month, a teacher's
 * adjustment history and the rules is `supervision.metrics`; adjusting a level
 * and closing the month is `supervision.edit_all`; editing the rules is
 * `supervision.configure`. The month is `YYYY-MM`; whether it may be read or
 * closed (not after the current one in Lima, ended) is the use case's.
 */

const MonthSchema = z.string().regex(RISK_MONTH);
const LevelSchema = z.enum(RISK_LEVELS);

const MonthParamsSchema = z.object({ month: MonthSchema });
const TeacherMonthParamsSchema = z.object({ month: MonthSchema, teacherId: z.string().uuid() });
const MonthQuerySchema = z.object({ month: MonthSchema.optional() });

const AdjustBodySchema = z.object({
  /** Null takes the adjustment back to the automatic level. */
  level: LevelSchema.nullable(),
  reason: z.string().max(MAX_RISK_REASON_LENGTH * 2),
});

/** Range and ordering are the domain's (422); here only the shape. */
const RulesSchema = z.object({
  scoreThreshold: z.number(),
  lateModeratePoints: z.number(),
  lateMajorPoints: z.number(),
  followUpPoints: z.number(),
  lowPoints: z.number(),
  mediumPoints: z.number(),
  highPoints: z.number(),
  respectCriterionKey: z.string().max(200),
  respectGraveScore: z.number(),
  trendMinSupervisions: z.number(),
  /** Hundredths: 60 = 0.60. */
  trendImprovedFactor: z.number(),
  /** Hundredths: 167 = 1.67. */
  trendWorsenedFactor: z.number(),
  lowerIfImproved: z.boolean(),
  standoutMinSupervisions: z.number(),
  /** Hundredths: 485 = 4.85. */
  standoutMinAverage: z.number(),
});

const FailureSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("criterion"), key: z.string(), /** The client's Spanish text: data. */ label: z.string(), count: z.number().int() }),
  z.object({ kind: z.literal("late"), count: z.number().int() }),
]);

const RowSchema = z.object({
  teacherId: z.string().uuid(),
  teacherName: z.string(),
  supervisionCount: z.number().int(),
  scoreSum: z.number().int(),
  scoreCount: z.number().int(),
  supervisionPoints: z.number().int(),
  incidentPoints: z.number().int(),
  totalPoints: z.number().int(),
  grave: z.boolean(),
  trend: z.enum(RISK_TRENDS),
  calcNote: z.enum(["grave", "lowered"]).nullable(),
  autoLevel: LevelSchema,
  topFailures: z.array(FailureSchema),
  adjustedLevel: LevelSchema.nullable(),
  adjustmentReason: z.string().nullable(),
  finalLevel: LevelSchema,
  previousLevel: LevelSchema.nullable(),
  /** The previous month is still open: its level was computed today. */
  previousProvisional: z.boolean(),
});

const MonthViewSchema = z.object({
  month: z.string(),
  /** Null while the month is open; ISO 8601, UTC. */
  closed: z.object({ closedAt: z.string().datetime(), closedByName: z.string().nullable() }).nullable(),
  /** Supervisions and incidents recorded after the close; 0 while open. */
  lateRecords: z.number().int(),
  levelCounts: z.object({
    standout: z.number().int(),
    none: z.number().int(),
    low: z.number().int(),
    medium: z.number().int(),
    high: z.number().int(),
  }),
  rows: z.array(RowSchema),
});

const AdjustmentSchema = z.object({
  teacherId: z.string().uuid(),
  level: LevelSchema.nullable(),
  reason: z.string(),
  /** ISO 8601, UTC. */
  createdAt: z.string().datetime(),
  createdByName: z.string().nullable(),
});

const IncidentSchema = z.object({
  /** `YYYY-MM-DD`, the day it happened. */
  incidentDate: z.string(),
  typeName: z.string(),
  points: z.number().int(),
  grave: z.boolean(),
});

const CriteriaSchema = z.array(z.object({ key: z.string(), label: z.string() }));

function serializeMonth(view: RiskMonthView): z.infer<typeof MonthViewSchema> {
  return {
    ...view,
    closed: view.closed ? { closedAt: view.closed.closedAt.toISOString(), closedByName: view.closed.closedByName } : null,
  };
}

function serializeAdjustment(adjustment: RiskAdjustment): z.infer<typeof AdjustmentSchema> {
  return { ...adjustment, createdAt: adjustment.createdAt.toISOString() };
}

export const getRiskMonthRoute = RouteBuilder.get("/supervision/risk")
  .docs({
    tags: ["Supervision"],
    summary: "The risk pyramid of a month; the previous month in Lima when none is given",
    description:
      "An open month is computed from today's records; a closed one is read from what was frozen at the close. 422 `supervision.risk_month_invalid` for a month after the current one.",
  })
  .can("supervision.metrics")
  .query(MonthQuerySchema)
  .response(200, MonthViewSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const { month } = request.query;
    const view = await container.useCases.supervision.risk.month.run(month === undefined ? {} : { month });
    reply.status(200).send(serializeMonth(view));
  });

export const adjustRiskLevelRoute = RouteBuilder.post("/supervision/risk/:month/teachers/:teacherId/adjustment")
  .docs({
    tags: ["Supervision"],
    summary: "Adjust a teacher's risk level for an open month, with a reason; a null level takes the adjustment back",
    description:
      "404 `supervision.risk_teacher_not_in_month`; 409 `supervision.risk_month_closed`; 422 `supervision.risk_field_invalid` (with `path`) or `supervision.risk_month_invalid`.",
  })
  .can("supervision.edit_all")
  .params(TeacherMonthParamsSchema)
  .body(AdjustBodySchema)
  .response(204, z.void())
  .response(404, ErrorResponseSchema)
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    await container.useCases.supervision.risk.adjust.run({
      actorId: request.currentUser!.id,
      month: request.params.month,
      teacherId: request.params.teacherId,
      level: request.body.level,
      reason: request.body.reason,
    });
    reply.status(204).send();
  });

export const listRiskAdjustmentsRoute = RouteBuilder.get("/supervision/risk/:month/teachers/:teacherId/adjustments")
  .docs({ tags: ["Supervision"], summary: "A teacher's adjustment history in a month: who, when, level and reason" })
  .can("supervision.metrics")
  .params(TeacherMonthParamsSchema)
  .response(200, z.object({ items: z.array(AdjustmentSchema) }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const items = await container.useCases.supervision.risk.adjustments.run({
      month: request.params.month,
      teacherId: request.params.teacherId,
    });
    reply.status(200).send({ items: items.map(serializeAdjustment) });
  });

export const listRiskIncidentsRoute = RouteBuilder.get("/supervision/risk/:month/teachers/:teacherId/incidents")
  .docs({
    tags: ["Supervision"],
    summary: "A teacher's live incidents in a month, newest day first: day, type, points and GRAVE — never the description or the recorder",
  })
  .can("supervision.metrics")
  .params(TeacherMonthParamsSchema)
  .response(200, z.object({ items: z.array(IncidentSchema) }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const items = await container.useCases.supervision.risk.incidents.run({
      month: request.params.month,
      teacherId: request.params.teacherId,
    });
    reply.status(200).send({ items });
  });

export const closeRiskMonthRoute = RouteBuilder.post("/supervision/risk/:month/close")
  .docs({
    tags: ["Supervision"],
    summary: "Close a month: its levels are frozen and the close cannot be undone",
    description: "409 `supervision.risk_month_closed`; 422 `supervision.risk_month_not_closable` while the month has not ended in Lima.",
  })
  .can("supervision.edit_all")
  .params(MonthParamsSchema)
  .response(200, z.object({ teachers: z.number().int() }))
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const closed = await container.useCases.supervision.risk.close.run({
      actorId: request.currentUser!.id,
      month: request.params.month,
    });
    reply.status(200).send(closed);
  });

export const getRiskRulesRoute = RouteBuilder.get("/supervision/risk/rules")
  .docs({
    tags: ["Supervision"],
    summary: "The 15 risk parameters and the criteria of the current form version, for the criterion select",
  })
  .can("supervision.metrics")
  .response(200, z.object({ rules: RulesSchema, criteria: CriteriaSchema }))
  .handler(async (_request, reply) => {
    reply.status(200).send(await container.useCases.supervision.risk.rules.run());
  });

export const updateRiskRulesRoute = RouteBuilder.put("/supervision/risk/rules")
  .docs({
    tags: ["Supervision"],
    summary: "Replace the risk parameters",
    description: "422 `supervision.risk_rules_invalid` (with `path`) for a value out of range, low < medium < high broken, or a criterion not in the current form.",
  })
  .can("supervision.configure")
  .body(RulesSchema)
  .response(200, z.object({ rules: RulesSchema }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const rules = await container.useCases.supervision.risk.updateRules.run({
      actorId: request.currentUser!.id,
      rules: request.body,
    });
    reply.status(200).send({ rules });
  });
