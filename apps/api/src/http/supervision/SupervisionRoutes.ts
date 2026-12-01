import {
  MAX_SUPERVISION_NOTES_LENGTH,
  SUPERVISION_ARRIVALS,
  SUPERVISION_DEVICE_ISSUES,
  WeeklySlotSchema,
  hasWrittenFeedback,
  type AuthenticatedUser,
  type PermissionKey,
  type SupervisableModuleRun,
  type SupervisionRecord,
} from "@ooc/domain";
import { z } from "zod";
import { container } from "@/container.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";

/**
 * Class supervision (OOC-168). Recording, one's own list, one supervision and
 * correcting it are `supervision.record_own`; everyone's list is
 * `supervision.view_all`. Reading or correcting someone else's supervision
 * widens with the session's own `view_all`/`edit_all` — read from the
 * session, never from the request. The supervisor is always the session.
 */

const PAGE_SIZE = 50;

const FormSchema = z.object({
  id: z.string().uuid(),
  version: z.string(),
  groups: z.array(
    z.object({
      key: z.string(),
      /** The client's Spanish text: data of the version. */
      label: z.string(),
      criteria: z.array(z.object({ key: z.string(), label: z.string() })),
    }),
  ),
});

const RunSchema = z.object({
  classGroupModuleId: z.string().uuid(),
  classGroupId: z.string().uuid(),
  classGroupCode: z.string(),
  courseName: z.string(),
  periodName: z.string(),
  teacherId: z.string().uuid(),
  teacherName: z.string(),
  module: z.number().int().nullable(),
  fullCourse: z.boolean(),
  slots: z.array(WeeklySlotSchema),
});

/** What the form sends, for recording and correcting. Ranges are the domain's (422), shapes are here (400). */
const FieldsSchema = z.object({
  /** The class day in Lima, `YYYY-MM-DD`. */
  sessionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  sessionNumber: z.number().int(),
  studentsConnected: z.number().int(),
  classroomCount: z.number().int(),
  deviceIssues: z.array(z.enum(SUPERVISION_DEVICE_ISSUES)).max(SUPERVISION_DEVICE_ISSUES.length),
  arrival: z.enum(SUPERVISION_ARRIVALS),
  requiresFollowUp: z.boolean(),
  positiveNotes: z.string().max(MAX_SUPERVISION_NOTES_LENGTH * 2).nullable(),
  improvementNotes: z.string().max(MAX_SUPERVISION_NOTES_LENGTH * 2).nullable(),
  /** Criterion key → rating; exactly the version's keys (422 `supervision.scores_mismatch`). */
  scores: z.record(z.string().max(20), z.number()),
});

const RowSchema = z.object({
  id: z.string().uuid(),
  sessionDate: z.string(),
  sessionNumber: z.number().int(),
  teacherName: z.string(),
  courseName: z.string(),
  classGroupCode: z.string(),
  module: z.number().int().nullable(),
  fullCourse: z.boolean(),
  slots: z.array(WeeklySlotSchema),
  supervisorName: z.string().nullable(),
  /** Either text says more than three characters — what the teacher's report needs. */
  hasWrittenFeedback: z.boolean(),
  /** ISO 8601, UTC. */
  createdAt: z.string().datetime(),
});

const DetailSchema = RowSchema.extend({
  formId: z.string().uuid(),
  formVersion: z.string(),
  /** The criteria of the version this supervision was filled in with. */
  groups: FormSchema.shape.groups,
  classGroupModuleId: z.string().uuid(),
  supervisorUserId: z.string(),
  studentsConnected: z.number().int(),
  classroomCount: z.number().int(),
  deviceIssues: z.array(z.enum(SUPERVISION_DEVICE_ISSUES)),
  arrival: z.enum(SUPERVISION_ARRIVALS),
  requiresFollowUp: z.boolean(),
  positiveNotes: z.string().nullable(),
  improvementNotes: z.string().nullable(),
  scores: z.record(z.string(), z.number().int()),
  /** Whether this session may correct it: her own, or `supervision.edit_all`. */
  canEdit: z.boolean(),
});

const ListSchema = z.object({
  items: z.array(RowSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
});

const PageQuerySchema = z.object({ page: z.coerce.number().int().min(1).max(100_000).default(1) });

/** The history's filters (OOC-172): the class day's month and the teacher. */
const OwnListQuerySchema = PageQuerySchema.extend({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  teacherId: z.string().uuid().optional(),
});
const AllListQuerySchema = OwnListQuerySchema.extend({ supervisorUserId: z.string().min(1).max(200).optional() });

function filtersOf(query: { month?: string; teacherId?: string }) {
  return {
    ...(query.month === undefined ? {} : { month: query.month }),
    ...(query.teacherId === undefined ? {} : { teacherId: query.teacherId }),
  };
}
const IdParamsSchema = z.object({ id: z.string().uuid() });

function serializeRow(record: SupervisionRecord): z.infer<typeof RowSchema> {
  return {
    id: record.id,
    sessionDate: record.sessionDate,
    sessionNumber: record.sessionNumber,
    teacherName: record.teacherName,
    courseName: record.courseName,
    classGroupCode: record.classGroupCode,
    module: record.module,
    fullCourse: record.fullCourse,
    slots: record.slots,
    supervisorName: record.supervisorName,
    hasWrittenFeedback: hasWrittenFeedback(record),
    createdAt: record.createdAt.toISOString(),
  };
}

const holds = (user: AuthenticatedUser, permission: PermissionKey) =>
  container.identity.staffAccess.permissionsOf(user).has(permission);

export const getSupervisionFormRoute = RouteBuilder.get("/supervision/form")
  .docs({ tags: ["Supervision"], summary: "The supervision form version in force: its groups and criteria" })
  .can("supervision.record_own")
  .response(200, FormSchema)
  .response(404, ErrorResponseSchema)
  .handler(async (_request, reply) => {
    reply.status(200).send(await container.useCases.supervision.form.run());
  });

export const listSupervisableRunsRoute = RouteBuilder.get("/supervision/module-runs")
  .docs({
    tags: ["Supervision"],
    summary: "The module runs the session may pick: supervisable and assigned to her",
    description:
      "Class group in progress or finished, not retired, erased or demo; the run alive, with a teacher and assigned to the session (OOC-169). By teacher, then code.",
  })
  .can("supervision.record_own")
  .response(200, z.object({ items: z.array(RunSchema) }))
  .handler(async (request, reply) => {
    // Only the runs assigned to the session (OOC-169).
    const items: SupervisableModuleRun[] = await container.useCases.supervision.runs.run({
      supervisorUserId: request.currentUser!.id,
    });
    reply.status(200).send({ items });
  });

export const recordSupervisionRoute = RouteBuilder.post("/supervisions")
  .docs({
    tags: ["Supervision"],
    summary: "Record a class supervision; the supervisor is the session",
    description:
      "Teacher, module and schedule are read from the module run on the server and frozen. 422 `supervision.module_run_not_supervisable`, `supervision.session_date_in_future`, `supervision.scores_mismatch` or `supervision.field_invalid` (with `path`); 409 `supervision.already_recorded` for a second one of the same run and day by the same supervisor.",
  })
  .can("supervision.record_own")
  .body(FieldsSchema.extend({ classGroupModuleId: z.string().uuid() }))
  .response(201, z.object({ id: z.string().uuid() }))
  .response(404, ErrorResponseSchema)
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const { classGroupModuleId, ...fields } = request.body;
    const created = await container.useCases.supervision.record.run({
      actorId: request.currentUser!.id,
      classGroupModuleId,
      fields,
    });
    reply.status(201).send(created);
  });

export const listOwnSupervisionsRoute = RouteBuilder.get("/supervisions/mine")
  .docs({ tags: ["Supervision"], summary: "The session's own supervisions, newest class day first" })
  .can("supervision.record_own")
  .query(OwnListQuerySchema)
  .response(200, ListSchema)
  .handler(async (request, reply) => {
    const { page } = request.query;
    const result = await container.useCases.supervision.list.run({
      supervisorUserId: request.currentUser!.id,
      ...filtersOf(request.query),
      page,
      pageSize: PAGE_SIZE,
    });
    reply.status(200).send({ items: result.items.map(serializeRow), total: result.total, page, pageSize: PAGE_SIZE });
  });

export const listAllSupervisionsRoute = RouteBuilder.get("/supervisions")
  .docs({ tags: ["Supervision"], summary: "Every supervisor's supervisions, newest class day first" })
  .can("supervision.view_all")
  .query(AllListQuerySchema)
  .response(200, ListSchema)
  .handler(async (request, reply) => {
    const { page, supervisorUserId } = request.query;
    const result = await container.useCases.supervision.list.run({
      supervisorUserId: supervisorUserId ?? null,
      ...filtersOf(request.query),
      page,
      pageSize: PAGE_SIZE,
    });
    reply.status(200).send({ items: result.items.map(serializeRow), total: result.total, page, pageSize: PAGE_SIZE });
  });

export const getSupervisionRoute = RouteBuilder.get("/supervisions/:id")
  .docs({
    tags: ["Supervision"],
    summary: "One supervision with the criteria of its version",
    description: "Someone else's is the same 404 as a missing one, unless the session holds `supervision.view_all`.",
  })
  .can("supervision.record_own")
  .params(IdParamsSchema)
  .response(200, DetailSchema)
  .response(404, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    const record = await container.useCases.supervision.get.run({
      id: request.params.id,
      actorId: user.id,
      canViewAll: holds(user, "supervision.view_all"),
    });
    reply.status(200).send({
      ...serializeRow(record),
      formId: record.formId,
      formVersion: record.formVersion,
      groups: record.formGroups,
      classGroupModuleId: record.classGroupModuleId,
      supervisorUserId: record.supervisorUserId,
      studentsConnected: record.studentsConnected,
      classroomCount: record.classroomCount,
      deviceIssues: record.deviceIssues,
      arrival: record.arrival,
      requiresFollowUp: record.requiresFollowUp,
      positiveNotes: record.positiveNotes,
      improvementNotes: record.improvementNotes,
      scores: record.scores,
      canEdit: record.supervisorUserId === user.id || holds(user, "supervision.edit_all"),
    });
  });

export const correctSupervisionRoute = RouteBuilder.put("/supervisions/:id")
  .docs({
    tags: ["Supervision"],
    summary: "Correct a supervision in place",
    description:
      "Every field but the run, the version and the supervisor. Someone else's is 404 unless the session holds `supervision.edit_all`. The audit log keeps the names of the changed fields; a correction that changes nothing writes nothing.",
  })
  .can("supervision.record_own")
  .params(IdParamsSchema)
  .body(FieldsSchema)
  .response(204, z.void())
  .response(404, ErrorResponseSchema)
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    await container.useCases.supervision.correct.run({
      id: request.params.id,
      actorId: user.id,
      canEditAll: holds(user, "supervision.edit_all"),
      fields: request.body,
    });
    reply.status(204).send();
  });

export const retireSupervisionRoute = RouteBuilder.delete("/supervisions/:id")
  .docs({
    tags: ["Supervision"],
    summary: "Retire a supervision (soft delete)",
    description:
      "Someone else's is 404 unless the session holds `supervision.edit_all`. Frees the supervisor, run and day to be recorded again; the audit log keeps the id.",
  })
  .can("supervision.record_own")
  .params(IdParamsSchema)
  .response(204, z.void())
  .response(404, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    await container.useCases.supervision.retire.run({
      id: request.params.id,
      actorId: user.id,
      canEditAll: holds(user, "supervision.edit_all"),
    });
    reply.status(204).send();
  });
