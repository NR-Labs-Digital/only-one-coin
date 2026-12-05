import { MAX_SURVEY_COMMENT_LENGTH, RISK_MONTH, type SurveyItemAverage } from "@ooc/domain";
import { z } from "zod";
import { container } from "@/container.js";
import { PortalProfileQuerySchema, requestedProfile } from "@/http/portal/profileQuery.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";

/**
 * The students' survey of their teacher (OOC-165). The portal reads and
 * answers by the session's account (`.roles("student")`, which a guardian's
 * account also carries, OOC-147); the panel's numbers are
 * `supervision.metrics`, the settings are read with it and changed with
 * `supervision.configure`. No route sends whose an answer is.
 */

const SurveyTextSchema = z.object({ "es-PE": z.string(), "pt-BR": z.string(), en: z.string() });

const SurveyFormSchema = z.object({
  version: z.string(),
  groups: z.array(
    z.object({
      key: z.string(),
      label: SurveyTextSchema,
      items: z.array(z.object({ key: z.string(), label: SurveyTextSchema })),
    }),
  ),
});

const PortalSurveysSchema = z.object({
  /** Null when no survey is open for the profile. */
  form: SurveyFormSchema.nullable(),
  surveys: z.array(
    z.object({
      enrollmentId: z.string().uuid(),
      courseName: z.string(),
      teacherName: z.string(),
      module: z.number().int().nullable(),
      fullCourse: z.boolean(),
      /** ISO 8601, UTC. */
      closesAt: z.string().datetime(),
      answered: z.boolean(),
    }),
  ),
});

export const listPortalSurveysRoute = RouteBuilder.get("/portal/surveys")
  .docs({
    tags: ["Portal"],
    summary: "The open surveys of the profile's teachers, and the version to answer",
    description: "One per enrollment with a confirmed seat in a module run whose survey window is open; `answered` once it was answered.",
  })
  .roles("student")
  .query(PortalProfileQuerySchema)
  .response(200, PortalSurveysSchema)
  .handler(async (request, reply) => {
    const view = await container.useCases.survey.listPortal.run({
      userId: request.currentUser!.id,
      profileId: requestedProfile(request.query),
    });
    reply.status(200).send({
      form: view.form ? { version: view.form.version, groups: view.form.groups } : null,
      surveys: view.surveys.map((survey) => ({ ...survey, closesAt: survey.closesAt.toISOString() })),
    });
  });

export const submitPortalSurveyRoute = RouteBuilder.post("/portal/surveys")
  .docs({
    tags: ["Portal"],
    summary: "Answer the survey of an enrollment's teacher",
    description:
      "Any enrollment of a profile the account reaches. 404 `student_survey.not_open` (not the account's, no confirmed seat, window closed), 409 `student_survey.already_answered` or `student_survey.outdated_version`, 422 `student_survey.answer_invalid` with `path`.",
  })
  .roles("student")
  .body(
    z.object({
      enrollmentId: z.string().uuid(),
      formVersion: z.string().min(1).max(50),
      /** Item key → 1 to 5; exactly the items of the version (the domain's, 422). */
      scores: z.record(z.string().max(20), z.number()).refine((scores) => Object.keys(scores).length <= 100),
      comment: z
        .string()
        .max(MAX_SURVEY_COMMENT_LENGTH * 2)
        .nullable(),
    }),
  )
  .response(204, z.null())
  .response(404, ErrorResponseSchema)
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    await container.useCases.survey.submit.run({ userId: request.currentUser!.id, ...request.body });
    reply.status(204).send(null);
  });

const ItemAverageSchema = z.object({
  key: z.string(),
  label: SurveyTextSchema,
  groupKey: z.string(),
  scoreSum: z.number().int(),
  scoreCount: z.number().int(),
});

const TotalsShape = {
  responses: z.number().int(),
  scoreSum: z.number().int(),
  scoreCount: z.number().int(),
  /** Ratings of 4 or 5. */
  highCount: z.number().int(),
};

const SurveyMetricsSchema = z.object({
  month: z.string(),
  enabled: z.boolean(),
  /** Module runs in progress, with students, that have no end day: no survey opens for them. */
  runsWithoutEndDay: z.number().int(),
  totals: z.object(TotalsShape),
  items: z.array(ItemAverageSchema),
  lowestItems: z.array(ItemAverageSchema),
  teachers: z.array(
    z.object({ teacherId: z.string().uuid(), teacherName: z.string(), ...TotalsShape, lowestItems: z.array(ItemAverageSchema) }),
  ),
});

const serializeItem = (item: SurveyItemAverage): z.infer<typeof ItemAverageSchema> => item;

export const getSurveyMetricsRoute = RouteBuilder.get("/supervision/survey/metrics")
  .docs({
    tags: ["Supervision"],
    summary: "The students' survey of a month (by the module run's end day); the previous month in Lima when none is given",
    description:
      "Counts and rating sums per teacher and per item, the lowest items — never whose an answer is, never a comment. 422 `supervision.metrics_month_invalid`.",
  })
  .can("supervision.metrics")
  .query(z.object({ month: z.string().regex(RISK_MONTH).optional() }))
  .response(200, SurveyMetricsSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const view = await container.useCases.survey.metrics.run(request.query.month === undefined ? {} : { month: request.query.month });
    reply.status(200).send({
      ...view,
      items: view.items.map(serializeItem),
      lowestItems: view.lowestItems.map(serializeItem),
      teachers: view.teachers.map((teacher) => ({ ...teacher, lowestItems: teacher.lowestItems.map(serializeItem) })),
    });
  });

/** Ranges are the domain's (422); here only the shape. */
const SurveySettingsSchema = z.object({ enabled: z.boolean(), daysBeforeEnd: z.number(), openHours: z.number() });

export const getSurveySettingsRoute = RouteBuilder.get("/supervision/survey/settings")
  .docs({ tags: ["Supervision"], summary: "Whether the students' survey is on, and its window" })
  .can("supervision.metrics")
  .response(200, SurveySettingsSchema)
  .handler(async (_request, reply) => {
    reply.status(200).send(await container.useCases.survey.settings.run());
  });

export const updateSurveySettingsRoute = RouteBuilder.put("/supervision/survey/settings")
  .docs({
    tags: ["Supervision"],
    summary: "Switch the students' survey on or off and change its window",
    description: "422 `student_survey.settings_invalid` (with `path`): days 0–30, hours 1–336, whole numbers.",
  })
  .can("supervision.configure")
  .body(SurveySettingsSchema)
  .response(200, SurveySettingsSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const rules = await container.useCases.survey.updateSettings.run({ actorId: request.currentUser!.id, rules: request.body });
    reply.status(200).send(rules);
  });
