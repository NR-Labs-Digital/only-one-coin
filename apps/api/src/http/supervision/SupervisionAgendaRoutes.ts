import { ClassGroupStatusSchema, MAX_SUPERVISION_BLOCKS, WeeklySlotSchema, type Agenda } from "@ooc/domain";
import { z } from "zod";
import { container } from "@/container.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";

/**
 * The supervisor's day (OOC-172). The own agenda is `supervision.record_own`
 * and always the session's; everyone's is a route of its own
 * (`supervision.view_all`), so coordination that only reads needs no
 * `record_own`. The time blocks are `supervision.configure`.
 */

/** A real calendar day, `YYYY-MM-DD` — `2026-02-30` is refused, not rolled over. */
export const DaySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year!, month! - 1, day!));
    return date.getUTCFullYear() === year && date.getUTCMonth() === month! - 1 && date.getUTCDate() === day;
  }, "Not a calendar day.");

const EntrySchema = z.object({
  classGroupModuleId: z.string().uuid(),
  classGroupCode: z.string(),
  courseName: z.string(),
  teacherId: z.string().uuid(),
  teacherName: z.string(),
  module: z.number().int().nullable(),
  fullCourse: z.boolean(),
  slots: z.array(WeeklySlotSchema),
  classGroupStatus: ClassGroupStatusSchema,
  startsOn: z.string().nullable(),
  endsOn: z.string().nullable(),
  moduleEndsOn: z.string().nullable(),
  studentCount: z.number().int(),
  classroomLinks: z.array(z.object({ module: z.number().int().nullable(), url: z.string() })),
  meetUrl: z.string().nullable(),
  supervisorUserId: z.string(),
  supervisorName: z.string(),
  /** The live supervision of this supervisor, run and day; null while not supervised. */
  supervisionId: z.string().uuid().nullable(),
});

const AgendaSchema = z.object({
  day: z.string(),
  /** Today in Lima: a later day shows the agenda but cannot be recorded. */
  today: z.string(),
  classrooms: z.array(EntrySchema),
  blocks: z.array(z.object({ time: z.string(), entries: z.array(EntrySchema) })),
});

const AgendaQuerySchema = z.object({ date: DaySchema.optional() });

const BlocksSchema = z.object({ blocks: z.array(z.string().max(10)).max(MAX_SUPERVISION_BLOCKS * 2) });

function serialize(agenda: Agenda & { today: string }): z.infer<typeof AgendaSchema> {
  return agenda;
}

export const getOwnSupervisionAgendaRoute = RouteBuilder.get("/supervision/agenda")
  .docs({
    tags: ["Supervision"],
    summary: "The session's day: the Classrooms to review and the assigned classes by time block",
    description: "`date` is a Lima calendar day (default: today); 400 when it is not a real day.",
  })
  .can("supervision.record_own")
  .query(AgendaQuerySchema)
  .response(200, AgendaSchema)
  .handler(async (request, reply) => {
    const { date } = request.query;
    const agenda = await container.useCases.supervision.agenda.run({
      supervisorUserId: request.currentUser!.id,
      ...(date === undefined ? {} : { day: date }),
    });
    reply.status(200).send(serialize(agenda));
  });

export const getAllSupervisionAgendaRoute = RouteBuilder.get("/supervision/agenda/all")
  .docs({
    tags: ["Supervision"],
    summary: "Every supervisor's day: one entry per assigned class and supervisor",
    description: "`date` is a Lima calendar day (default: today); 400 when it is not a real day.",
  })
  .can("supervision.view_all")
  .query(AgendaQuerySchema)
  .response(200, AgendaSchema)
  .handler(async (request, reply) => {
    const { date } = request.query;
    const agenda = await container.useCases.supervision.agenda.run({
      supervisorUserId: null,
      ...(date === undefined ? {} : { day: date }),
    });
    reply.status(200).send(serialize(agenda));
  });

export const getSupervisionSettingsRoute = RouteBuilder.get("/supervision/settings")
  .docs({ tags: ["Supervision"], summary: "The supervision time blocks (Lima HH:MM)" })
  .can("supervision.configure")
  .response(200, z.object({ blocks: z.array(z.string()) }))
  .handler(async (_request, reply) => {
    reply.status(200).send({ blocks: await container.useCases.supervision.blocks.run() });
  });

export const updateSupervisionSettingsRoute = RouteBuilder.put("/supervision/settings")
  .docs({
    tags: ["Supervision"],
    summary: "Replace the supervision time blocks",
    description: "Stored trimmed, sorted and without repeats. 422 `supervision.blocks_invalid` for an empty list, more than 24, or a time not HH:MM.",
  })
  .can("supervision.configure")
  .body(BlocksSchema)
  .response(200, z.object({ blocks: z.array(z.string()) }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const blocks = await container.useCases.supervision.updateBlocks.run({
      actorId: request.currentUser!.id,
      blocks: request.body.blocks,
    });
    reply.status(200).send({ blocks });
  });

export const listSupervisionTeachersRoute = RouteBuilder.get("/supervision/teachers")
  .docs({ tags: ["Supervision"], summary: "Active teachers of the board, by name: id and name only" })
  .can("supervision.record_own")
  .response(200, z.object({ items: z.array(z.object({ id: z.string().uuid(), name: z.string() })) }))
  .handler(async (_request, reply) => {
    reply.status(200).send({ items: await container.useCases.supervision.teachers.run() });
  });
