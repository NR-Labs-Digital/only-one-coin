import {
  ASSESSMENT_SECTIONS,
  GRADE_REGISTER_STATUSES,
  MAX_GRADE,
  MIN_GRADE,
  type AssessmentScheme,
  type GradeAssessment,
  type GradeEntryInput,
  type GradeInput,
  type RecordedGrade,
} from "@ooc/domain";
import { z } from "zod";
import { container } from "@/container.js";
import { IdParamsSchema } from "@/http/catalog/CatalogSchemas.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";

/** Each exam's score as typed, by the exam's key — or `"not_sat"` (*No rindió*), OOC-181. */
export const ExamScoresSchema = z
  .record(z.string().min(1).max(60), z.union([z.number(), z.literal("not_sat")]))
  .refine((scores) => Object.keys(scores).length <= 40, { message: "Too many exams" });

/** The exams behind a grade, with the scheme and intensive flag frozen on it (OOC-181). */
export const GradeExamsSchema = z.object({
  schemeId: z.string().uuid(),
  intensive: z.boolean(),
  scores: ExamScoresSchema,
});

export const AssessmentSchemeSchema = z.object({
  id: z.string().uuid(),
  key: z.string(),
  name: z.string(),
  exams: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      section: z.enum(ASSESSMENT_SECTIONS),
      maxInput: z.number().int(),
      bands: z.array(z.object({ from: z.number().int(), to: z.number().int(), points: z.number().int() })).nullable(),
    }),
  ),
});

/** How the course grades today: its scheme and intensive flag — null = a single final grade (OOC-181). */
export const GradeAssessmentSchema = z.object({ schemeId: z.string().uuid(), intensive: z.boolean() }).nullable();

export function serializeAssessment(assessment: GradeAssessment | null): z.infer<typeof GradeAssessmentSchema> {
  return assessment ? { schemeId: assessment.scheme.id, intensive: assessment.intensive } : null;
}

export function serializeScheme(scheme: AssessmentScheme): z.infer<typeof AssessmentSchemeSchema> {
  return { id: scheme.id, key: scheme.key, name: scheme.name, exams: scheme.exams };
}

/** One seat's grade as it counts: the final exam's, or DA in its place (`grade: null`). */
export const RecordedGradeSchema = z.object({
  enrollmentId: z.string().uuid(),
  grade: z.number().nullable(),
  didNotSit: z.boolean(),
  /** The exams the grade was computed from (OOC-181); null on a single final grade. */
  exams: GradeExamsSchema.nullable(),
  /** When it was first posted — ISO 8601, UTC. */
  recordedAt: z.string().datetime(),
  /** When it last changed — the teacher's edit or the supervision's correction; null = as posted. */
  correctedAt: z.string().datetime().nullable(),
  /** Who made that last change (OOC-180); null = as posted. */
  changedBy: z.enum(["teacher", "supervision"]).nullable(),
  /** The status of the register it was posted into (OOC-180); null on a grade from before registers. */
  registerStatus: z.enum(GRADE_REGISTER_STATUSES).nullable(),
  /** Counts for advancing and the certificate: the register is official, or there is none. */
  official: z.boolean(),
});

export function serializeGrade(grade: RecordedGrade): z.infer<typeof RecordedGradeSchema> {
  return {
    enrollmentId: grade.enrollmentId,
    grade: grade.value.kind === "score" ? grade.value.score : null,
    didNotSit: grade.value.kind === "did_not_sit",
    exams: grade.exams,
    recordedAt: grade.recordedAt.toISOString(),
    correctedAt: grade.correctedAt ? grade.correctedAt.toISOString() : null,
    changedBy: grade.changedBy,
    registerStatus: grade.registerStatus,
    official: grade.official,
  };
}

/** What a posting answers: written now, skipped as a retry, and whether it finished the module (OOC-102). */
export const RecordGradesResponseSchema = z.object({
  recorded: z.number().int(),
  alreadyRecorded: z.number().int(),
  finished: z.boolean(),
});

// The grades already posted in one of the teacher's class groups (OOC-38).
// Another teacher's class group answers 404, like reading it.
export const listOwnClassGroupGradesRoute = RouteBuilder.get("/teaching/class-groups/:id/grades")
  .docs({
    tags: ["Teaching"],
    summary: "The final grades posted in one of the signed-in teacher's class groups",
  })
  .can("teaching.own_grades")
  .params(IdParamsSchema)
  .response(
    200,
    z.object({
      items: z.array(RecordedGradeSchema),
      /** How the course grades today (OOC-181); null = a single final grade. */
      assessment: GradeAssessmentSchema,
      /** The course's scheme and every one frozen on a grade here, to draw the sheet. */
      schemes: z.array(AssessmentSchemeSchema),
    }),
  )
  .response(404, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const sheet = await container.useCases.teaching.listOwnClassGroupGrades.run({
      userId: request.currentUser!.id,
      classGroupId: request.params.id,
    });
    reply.status(200).send({
      items: sheet.grades.map(serializeGrade),
      assessment: serializeAssessment(sheet.assessment),
      schemes: sheet.schemes.map(serializeScheme),
    });
  });

/**
 * A grade as sent: the final grade typed (`grade`, or `"da"` for the exam not
 * sat), or — on a course graded by exam (OOC-181) — each exam's score
 * (`exams`), the final grade computed by the API. Exactly one of the two.
 */
export const GradeValueBodySchema = z
  .object({
    grade: z.union([z.number().min(MIN_GRADE).max(MAX_GRADE), z.literal("da")]).optional(),
    exams: ExamScoresSchema.optional(),
  })
  .refine((body) => (body.grade === undefined) !== (body.exams === undefined), {
    message: "Send either grade or exams",
  });

export function toGradeInput(body: { grade?: number | "da"; exams?: Record<string, number | "not_sat"> }): GradeInput {
  if (body.exams !== undefined) return { kind: "exams", scores: body.exams };
  return { kind: "final", value: body.grade === "da" ? { kind: "did_not_sit" } : { kind: "score", score: body.grade ?? 0 } };
}

export const GradeEntrySchema = z
  .object({
    enrollmentId: z.string().uuid(),
    /** The final exam's grade, or `"da"` for the exam not sat. */
    grade: z.union([z.number().min(MIN_GRADE).max(MAX_GRADE), z.literal("da")]).optional(),
    /** Each exam's score, on a course graded by exam (OOC-181). */
    exams: ExamScoresSchema.optional(),
  })
  .refine((entry) => (entry.grade === undefined) !== (entry.exams === undefined), {
    message: "Send either grade or exams",
  });

export function toGradeEntry(entry: z.infer<typeof GradeEntrySchema>): GradeEntryInput {
  return { enrollmentId: entry.enrollmentId, input: toGradeInput(entry) };
}

// Posting final grades — one, or the sheet's batch (OOC-38). The same value
// again is a no-op, so a sheet that lost its connection resends safely;
// changing one is the edit route below (OOC-180).
export const recordOwnClassGroupGradesRoute = RouteBuilder.post("/teaching/class-groups/:id/grades")
  .docs({
    tags: ["Teaching"],
    summary: "Post final grades in one of the signed-in teacher's class groups",
    description:
      "One grade per confirmed seat, into the run's open grade register — only while it is the teacher's (not sent, or returned; 422 `teaching.grade_register_locked` otherwise). Resending the same value is a no-op; a different value on a graded seat is 409 and nothing is written. The batch that leaves every confirmed seat graded moves an in-progress class group to finished.",
  })
  .can("teaching.own_grades")
  .params(IdParamsSchema)
  .body(z.object({ entries: z.array(GradeEntrySchema).min(1).max(500) }))
  .response(200, RecordGradesResponseSchema)
  .response(400, ErrorResponseSchema)
  .response(404, ErrorResponseSchema)
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const entries = request.body.entries.map(toGradeEntry);
    const result = await container.useCases.teaching.recordOwnClassGroupGrades.run({
      userId: request.currentUser!.id,
      classGroupId: request.params.id,
      entries,
    });
    reply.status(200).send(result);
  });
