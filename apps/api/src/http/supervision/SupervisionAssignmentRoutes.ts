import { ClassGroupStatusSchema, WeeklySlotSchema } from "@ooc/domain";
import { z } from "zod";
import { container } from "@/container.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";

/**
 * Assigning module runs to supervisors (OOC-169), all `supervision.assign`.
 * The actor is always the session; who may be assigned is decided by the
 * use case from the supervisor's cargo, never by the request.
 */

const PAGE_SIZE = 50;
const MAX_IDS = 200;

const SupervisorSchema = z.object({ userId: z.string(), name: z.string(), email: z.string() });

const AssignableRunSchema = z.object({
  classGroupModuleId: z.string().uuid(),
  classGroupId: z.string().uuid(),
  classGroupCode: z.string(),
  classGroupStatus: ClassGroupStatusSchema,
  courseName: z.string(),
  periodId: z.string().uuid(),
  periodName: z.string(),
  teacherId: z.string().uuid().nullable(),
  teacherName: z.string().nullable(),
  module: z.number().int().nullable(),
  fullCourse: z.boolean(),
  slots: z.array(WeeklySlotSchema),
  studentCount: z.number().int(),
  /** `eligible: false` = her cargo no longer records supervisions. */
  supervisors: z.array(z.object({ userId: z.string(), name: z.string(), eligible: z.boolean() })),
});

const ListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  periodId: z.string().uuid().optional(),
  teacherId: z.string().uuid().optional(),
  supervisorUserId: z.string().min(1).max(200).optional(),
  unassigned: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  /** A supervision block, `HH:MM`: the runs with a slot in it, by the agenda's rule. */
  block: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
});

const ChangeBodySchema = z
  .object({
    supervisorUserId: z.string().min(1).max(200),
    add: z.array(z.string().uuid()).max(MAX_IDS),
    remove: z.array(z.string().uuid()).max(MAX_IDS),
  })
  .refine((body) => !body.add.some((id) => body.remove.includes(id)), {
    message: "An id cannot be both added and removed.",
    path: ["remove"],
  });

export const listSupervisorsRoute = RouteBuilder.get("/supervision/supervisors")
  .docs({
    tags: ["Supervision"],
    summary: "The staff accounts coordination may assign module runs to",
    description: "Live staff whose cargo holds `supervision.record_own`, by name.",
  })
  .can("supervision.assign")
  .response(200, z.object({ items: z.array(SupervisorSchema) }))
  .handler(async (_request, reply) => {
    const accounts = await container.useCases.supervision.assignments.supervisors.run();
    reply.status(200).send({ items: accounts.map(({ userId, name, email }) => ({ userId, name, email })) });
  });

export const listSupervisionAssignmentsRoute = RouteBuilder.get("/supervision/assignments")
  .docs({
    tags: ["Supervision"],
    summary: "Assignable module runs with their supervisors",
    description:
      "Runs alive in a class group that is not closed, retired, erased or demo — newest period first, then code and module. `unassigned=true` keeps the runs nobody supervises; `block` keeps the runs with a slot in that supervision block (the agenda's rule) — a block not configured matches nothing. `blocks` are the configured blocks, for the filter.",
  })
  .can("supervision.assign")
  .query(ListQuerySchema)
  .response(
    200,
    z.object({
      items: z.array(AssignableRunSchema),
      total: z.number().int(),
      page: z.number().int(),
      pageSize: z.number().int(),
      blocks: z.array(z.string()),
    }),
  )
  .handler(async (request, reply) => {
    const { page, periodId, teacherId, supervisorUserId, unassigned, block } = request.query;
    const result = await container.useCases.supervision.assignments.runs.run({
      page,
      pageSize: PAGE_SIZE,
      ...(periodId === undefined ? {} : { periodId }),
      ...(teacherId === undefined ? {} : { teacherId }),
      ...(supervisorUserId === undefined ? {} : { supervisorUserId }),
      ...(unassigned === undefined ? {} : { unassigned }),
      ...(block === undefined ? {} : { block }),
    });
    reply.status(200).send({
      items: result.items.map((run) => ({
        ...run,
        supervisors: run.supervisors.map(({ userId, name, eligible }) => ({ userId, name, eligible })),
      })),
      total: result.total,
      page,
      pageSize: PAGE_SIZE,
      blocks: result.blocks,
    });
  });

export const changeSupervisionAssignmentsRoute = RouteBuilder.put("/supervision/assignments")
  .docs({
    tags: ["Supervision"],
    summary: "Assign module runs to a supervisor, or take them back",
    description:
      "One transaction, idempotent; answers what actually changed. 422 `supervision.supervisor_not_eligible` or `supervision.module_run_not_assignable` when adding; removing is never refused.",
  })
  .can("supervision.assign")
  .body(ChangeBodySchema)
  .response(200, z.object({ added: z.array(z.string().uuid()), removed: z.array(z.string().uuid()) }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const result = await container.useCases.supervision.assignments.change.run({
      actorId: request.currentUser!.id,
      ...request.body,
    });
    reply.status(200).send(result);
  });
