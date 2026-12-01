import {
  MAX_INCIDENT_DESCRIPTION_LENGTH,
  MAX_INCIDENT_TYPE_NAME_LENGTH,
  type AuthenticatedUser,
  type IncidentRecord,
  type PermissionKey,
} from "@ooc/domain";
import { z } from "zod";
import { container } from "@/container.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";
import { DaySchema } from "./SupervisionAgendaRoutes.js";

/**
 * Supervision incidents and their types (OOC-173). Recording and one's own
 * are `supervision.record_own`; everyone's list is `supervision.view_all`;
 * editing the types is `supervision.configure`. Reading or correcting
 * someone else's incident widens with the session's own `view_all`/`edit_all`.
 */

const PAGE_SIZE = 50;

const holds = (user: AuthenticatedUser, permission: PermissionKey) =>
  container.identity.staffAccess.permissionsOf(user).has(permission);

const TypeSchema = z.object({
  id: z.string().uuid(),
  /** Coordination's Spanish text: data, not a locale string. */
  name: z.string(),
  points: z.number().int(),
  grave: z.boolean(),
  position: z.number().int(),
});

const TypeBodySchema = z.object({
  name: z.string().max(MAX_INCIDENT_TYPE_NAME_LENGTH * 2),
  points: z.number(),
  grave: z.boolean(),
  position: z.number(),
});

const IncidentBodySchema = z.object({
  incidentDate: DaySchema,
  teacherId: z.string().uuid(),
  typeId: z.string().uuid(),
  description: z.string().max(MAX_INCIDENT_DESCRIPTION_LENGTH * 2),
});

const IncidentSchema = z.object({
  id: z.string().uuid(),
  incidentDate: z.string(),
  teacherId: z.string().uuid(),
  teacherName: z.string(),
  typeId: z.string().uuid(),
  typeName: z.string(),
  /** Frozen from the type when recorded. */
  points: z.number().int(),
  grave: z.boolean(),
  description: z.string(),
  recordedByUserId: z.string(),
  recordedByName: z.string().nullable(),
  /** ISO 8601, UTC. */
  createdAt: z.string().datetime(),
});

const SummarySchema = z.object({
  total: z.number().int(),
  points: z.number().int(),
  grave: z.number().int(),
  byTeacher: z.array(
    z.object({ teacherId: z.string().uuid(), teacherName: z.string(), count: z.number().int(), points: z.number().int(), grave: z.number().int() }),
  ),
  byType: z.array(z.object({ typeId: z.string().uuid(), typeName: z.string(), count: z.number().int(), points: z.number().int() })),
});

const ListSchema = z.object({
  items: z.array(IncidentSchema),
  total: z.number().int(),
  page: z.number().int(),
  pageSize: z.number().int(),
  summary: SummarySchema,
});

const OwnListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  teacherId: z.string().uuid().optional(),
  typeId: z.string().uuid().optional(),
});
const AllListQuerySchema = OwnListQuerySchema.extend({ recordedByUserId: z.string().min(1).max(200).optional() });

const IdParamsSchema = z.object({ id: z.string().uuid() });

function serialize(record: IncidentRecord): z.infer<typeof IncidentSchema> {
  return {
    id: record.id,
    incidentDate: record.incidentDate,
    teacherId: record.teacherId,
    teacherName: record.teacherName,
    typeId: record.typeId,
    typeName: record.typeName,
    points: record.points,
    grave: record.grave,
    description: record.description,
    recordedByUserId: record.recordedByUserId,
    recordedByName: record.recordedByName,
    createdAt: record.createdAt.toISOString(),
  };
}

function filtersOf(query: { month?: string; teacherId?: string; typeId?: string }) {
  return {
    ...(query.month === undefined ? {} : { month: query.month }),
    ...(query.teacherId === undefined ? {} : { teacherId: query.teacherId }),
    ...(query.typeId === undefined ? {} : { typeId: query.typeId }),
  };
}

// Types ------------------------------------------------------------------------

export const listIncidentTypesRoute = RouteBuilder.get("/supervision/incident-types")
  .docs({ tags: ["Supervision"], summary: "Live incident types, by position then name" })
  .can("supervision.record_own")
  .response(200, z.object({ items: z.array(TypeSchema) }))
  .handler(async (_request, reply) => {
    reply.status(200).send({ items: await container.useCases.supervision.incidents.types.run() });
  });

export const createIncidentTypeRoute = RouteBuilder.post("/supervision/incident-types")
  .docs({
    tags: ["Supervision"],
    summary: "Add an incident type",
    description: "409 `supervision.incident_type_name_taken` for a live name ignoring case, accents and spaces; 422 `supervision.incident_field_invalid` (with `path`).",
  })
  .can("supervision.configure")
  .body(TypeBodySchema)
  .response(201, z.object({ id: z.string().uuid() }))
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const created = await container.useCases.supervision.incidents.createType.run({
      actorId: request.currentUser!.id,
      fields: request.body,
    });
    reply.status(201).send(created);
  });

export const updateIncidentTypeRoute = RouteBuilder.put("/supervision/incident-types/:id")
  .docs({
    tags: ["Supervision"],
    summary: "Change an incident type; recorded incidents keep their frozen points and GRAVE",
  })
  .can("supervision.configure")
  .params(IdParamsSchema)
  .body(TypeBodySchema)
  .response(204, z.void())
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    await container.useCases.supervision.incidents.updateType.run({
      actorId: request.currentUser!.id,
      id: request.params.id,
      fields: request.body,
    });
    reply.status(204).send();
  });

export const retireIncidentTypeRoute = RouteBuilder.delete("/supervision/incident-types/:id")
  .docs({
    tags: ["Supervision"],
    summary: "Retire an incident type; old incidents keep showing its name",
    description: "409 `supervision.incident_type_last` for the last live type.",
  })
  .can("supervision.configure")
  .params(IdParamsSchema)
  .response(204, z.void())
  .response(409, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    await container.useCases.supervision.incidents.retireType.run({ actorId: request.currentUser!.id, id: request.params.id });
    reply.status(204).send();
  });

// Incidents --------------------------------------------------------------------

export const recordIncidentRoute = RouteBuilder.post("/supervision/incidents")
  .docs({
    tags: ["Supervision"],
    summary: "Record an incident; the recorder is the session and the type's points and GRAVE are frozen",
    description:
      "422 `supervision.incident_type_not_found`, `supervision.incident_teacher_not_eligible`, `supervision.incident_date_in_future` or `supervision.incident_field_invalid` (with `path`).",
  })
  .can("supervision.record_own")
  .body(IncidentBodySchema)
  .response(201, z.object({ id: z.string().uuid() }))
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const created = await container.useCases.supervision.incidents.record.run({
      actorId: request.currentUser!.id,
      fields: request.body,
    });
    reply.status(201).send(created);
  });

export const listOwnIncidentsRoute = RouteBuilder.get("/supervision/incidents/mine")
  .docs({ tags: ["Supervision"], summary: "The session's incidents, newest day first, with the summary of the filter" })
  .can("supervision.record_own")
  .query(OwnListQuerySchema)
  .response(200, ListSchema)
  .handler(async (request, reply) => {
    const { page } = request.query;
    const result = await container.useCases.supervision.incidents.list.run({
      recordedByUserId: request.currentUser!.id,
      ...filtersOf(request.query),
      page,
      pageSize: PAGE_SIZE,
    });
    reply.status(200).send({ items: result.items.map(serialize), total: result.total, page, pageSize: PAGE_SIZE, summary: result.summary });
  });

export const listAllIncidentsRoute = RouteBuilder.get("/supervision/incidents")
  .docs({ tags: ["Supervision"], summary: "Everyone's incidents, newest day first, with the summary of the filter" })
  .can("supervision.view_all")
  .query(AllListQuerySchema)
  .response(200, ListSchema)
  .handler(async (request, reply) => {
    const { page, recordedByUserId } = request.query;
    const result = await container.useCases.supervision.incidents.list.run({
      recordedByUserId: recordedByUserId ?? null,
      ...filtersOf(request.query),
      page,
      pageSize: PAGE_SIZE,
    });
    reply.status(200).send({ items: result.items.map(serialize), total: result.total, page, pageSize: PAGE_SIZE, summary: result.summary });
  });

export const getIncidentRoute = RouteBuilder.get("/supervision/incidents/:id")
  .docs({
    tags: ["Supervision"],
    summary: "One incident",
    description: "Someone else's is the same 404 as a missing one, unless the session holds `supervision.view_all`.",
  })
  .can("supervision.record_own")
  .params(IdParamsSchema)
  .response(200, IncidentSchema.extend({ canEdit: z.boolean() }))
  .response(404, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    const record = await container.useCases.supervision.incidents.get.run({
      id: request.params.id,
      actorId: user.id,
      canViewAll: holds(user, "supervision.view_all"),
    });
    reply.status(200).send({
      ...serialize(record),
      canEdit: record.recordedByUserId === user.id || holds(user, "supervision.edit_all"),
    });
  });

export const correctIncidentRoute = RouteBuilder.put("/supervision/incidents/:id")
  .docs({
    tags: ["Supervision"],
    summary: "Correct an incident in place",
    description:
      "A new type refreezes its points and GRAVE; the same type keeps the frozen ones. Someone else's is 404 unless the session holds `supervision.edit_all`.",
  })
  .can("supervision.record_own")
  .params(IdParamsSchema)
  .body(IncidentBodySchema)
  .response(204, z.void())
  .response(404, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    await container.useCases.supervision.incidents.correct.run({
      id: request.params.id,
      actorId: user.id,
      canEditAll: holds(user, "supervision.edit_all"),
      fields: request.body,
    });
    reply.status(204).send();
  });

export const retireIncidentRoute = RouteBuilder.delete("/supervision/incidents/:id")
  .docs({ tags: ["Supervision"], summary: "Retire an incident (soft delete)" })
  .can("supervision.record_own")
  .params(IdParamsSchema)
  .response(204, z.void())
  .response(404, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    await container.useCases.supervision.incidents.retire.run({
      id: request.params.id,
      actorId: user.id,
      canEditAll: holds(user, "supervision.edit_all"),
    });
    reply.status(204).send();
  });
