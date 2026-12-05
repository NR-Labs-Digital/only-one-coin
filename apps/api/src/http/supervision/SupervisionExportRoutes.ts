import { Readable } from "node:stream";
import {
  ForbiddenError,
  RISK_MONTH,
  type AuthenticatedUser,
  type IncidentRecord,
  type PermissionKey,
  type ReportSendExportRow,
  type RiskRowView,
  type SupervisionRecord,
} from "@ooc/domain";
import type { FastifyReply } from "fastify";
import { z } from "zod";
import { container } from "@/container.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { RATE_LIMITS } from "@/shared/http/rateLimit.js";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";

/**
 * The supervision module as files (OOC-179). Each view the screen lists —
 * the history, the incidents, the month's report sends and the pyramid —
 * leaves as NDJSON, one row per line, every page under the screen's filters;
 * apps/app writes the CSV in the reader's language through `csv.ts`, like the
 * student export (OOC-121). The use case writes `supervision.exported` to the
 * audit log before the first row.
 *
 * Who: `supervision.export`, and also the permission that reads the view —
 * `view_all` for the history and the incidents, `reports` for the sends,
 * `metrics` for the pyramid. A cargo given the export alone takes nothing out
 * it could not see (403 `supervision.export_view_forbidden`).
 */

const MonthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);

const holds = (user: AuthenticatedUser, permission: PermissionKey) =>
  container.identity.staffAccess.permissionsOf(user).has(permission);

function requireView(user: AuthenticatedUser, permission: PermissionKey, path: string): void {
  if (!holds(user, permission)) {
    throw new ForbiddenError({
      reason: "supervision.export_view_forbidden",
      message: `Exporting this view also needs ${permission}.`,
      path,
    });
  }
}

async function* ndjson<T>(batches: AsyncGenerator<T[]>, serialize: (row: T) => unknown): AsyncGenerator<string> {
  for await (const batch of batches) {
    yield batch.map((row) => `${JSON.stringify(serialize(row))}\n`).join("");
  }
}

function sendNdjson<T>(
  reply: FastifyReply,
  result: { rowCount: number; batches: AsyncGenerator<T[]> },
  serialize: (row: T) => unknown,
) {
  return reply
    .status(200)
    .header("content-type", "application/x-ndjson; charset=utf-8")
    .header("cache-control", "no-store")
    .header("x-row-count", String(result.rowCount))
    .send(Readable.from(ndjson(result.batches, serialize)));
}

/** One supervision with everything the form holds; the criteria's text is data of its version. */
export function serializeSupervisionExportRow(record: SupervisionRecord) {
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
    formVersion: record.formVersion,
    criteria: record.formGroups.flatMap((group) => group.criteria.map((criterion) => ({ key: criterion.key, label: criterion.label }))),
    scores: record.scores,
    studentsConnected: record.studentsConnected,
    classroomCount: record.classroomCount,
    deviceIssues: record.deviceIssues,
    arrival: record.arrival,
    requiresFollowUp: record.requiresFollowUp,
    positiveNotes: record.positiveNotes,
    improvementNotes: record.improvementNotes,
    createdAt: record.createdAt.toISOString(),
  };
}

export function serializeIncidentExportRow(record: IncidentRecord) {
  return {
    id: record.id,
    incidentDate: record.incidentDate,
    teacherName: record.teacherName,
    typeName: record.typeName,
    points: record.points,
    grave: record.grave,
    description: record.description,
    recordedByName: record.recordedByName,
    createdAt: record.createdAt.toISOString(),
  };
}

export function serializeReportSendExportRow(row: ReportSendExportRow) {
  return {
    teacherName: row.teacherName,
    version: row.version,
    attempt: row.attempt,
    sentAt: row.sentAt.toISOString(),
    sentByName: row.sentByName,
    delivery: row.delivery,
  };
}

export function serializeRiskExportRow(month: string, row: RiskRowView) {
  return {
    month,
    teacherName: row.teacherName,
    supervisionCount: row.supervisionCount,
    scoreSum: row.scoreSum,
    scoreCount: row.scoreCount,
    supervisionPoints: row.supervisionPoints,
    incidentPoints: row.incidentPoints,
    totalPoints: row.totalPoints,
    grave: row.grave,
    trend: row.trend,
    autoLevel: row.autoLevel,
    adjustedLevel: row.adjustedLevel,
    adjustmentReason: row.adjustmentReason,
    finalLevel: row.finalLevel,
    previousLevel: row.previousLevel,
    previousProvisional: row.previousProvisional,
  };
}

const ExportDocs = (summary: string, description: string) => ({ tags: ["Supervision"], summary, description });

export const exportSupervisionsRoute = RouteBuilder.get("/supervisions/export")
  .docs(
    ExportDocs(
      "Export everyone's supervisions as NDJSON",
      "The history's *Todas* under the same filters, every page, newest class day first. Also needs `supervision.view_all`. Writes `supervision.exported` before the first row.",
    ),
  )
  .can("supervision.export")
  .rateLimit(RATE_LIMITS.staff, RATE_LIMITS.supervisionExport)
  .query(
    z.object({
      month: MonthSchema.optional(),
      teacherId: z.string().uuid().optional(),
      supervisorUserId: z.string().min(1).max(200).optional(),
    }),
  )
  .response(400, ErrorResponseSchema)
  .response(403, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    requireView(user, "supervision.view_all", request.url);
    const { month, teacherId, supervisorUserId } = request.query;
    const result = await container.useCases.supervision.exports.supervisions.run({
      actorId: user.id,
      filters: {
        ...(month === undefined ? {} : { month }),
        ...(teacherId === undefined ? {} : { teacherId }),
        ...(supervisorUserId === undefined ? {} : { supervisorUserId }),
      },
    });
    return sendNdjson(reply, result, serializeSupervisionExportRow);
  });

export const exportIncidentsRoute = RouteBuilder.get("/supervision/incidents/export")
  .docs(
    ExportDocs(
      "Export everyone's incidents as NDJSON",
      "The incident list under the same filters, every page. Also needs `supervision.view_all`. Writes `supervision.exported` before the first row.",
    ),
  )
  .can("supervision.export")
  .rateLimit(RATE_LIMITS.staff, RATE_LIMITS.supervisionExport)
  .query(
    z.object({
      month: MonthSchema.optional(),
      teacherId: z.string().uuid().optional(),
      typeId: z.string().uuid().optional(),
      recordedByUserId: z.string().min(1).max(200).optional(),
    }),
  )
  .response(400, ErrorResponseSchema)
  .response(403, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    requireView(user, "supervision.view_all", request.url);
    const { month, teacherId, typeId, recordedByUserId } = request.query;
    const result = await container.useCases.supervision.exports.incidents.run({
      actorId: user.id,
      filters: {
        ...(month === undefined ? {} : { month }),
        ...(teacherId === undefined ? {} : { teacherId }),
        ...(typeId === undefined ? {} : { typeId }),
        ...(recordedByUserId === undefined ? {} : { recordedByUserId }),
      },
    });
    return sendNdjson(reply, result, serializeIncidentExportRow);
  });

export const exportReportSendsRoute = RouteBuilder.get("/supervision/reports/sends/export")
  .docs(
    ExportDocs(
      "Export the month's report send attempts as NDJSON",
      "Every attempt of every version, by teacher; never the address. Also needs `supervision.reports`. Writes `supervision.exported` before the first row.",
    ),
  )
  .can("supervision.export")
  .rateLimit(RATE_LIMITS.staff, RATE_LIMITS.supervisionExport)
  .query(z.object({ month: MonthSchema }))
  .response(400, ErrorResponseSchema)
  .response(403, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    requireView(user, "supervision.reports", request.url);
    const result = await container.useCases.supervision.exports.reportSends.run({
      actorId: user.id,
      month: request.query.month,
    });
    return sendNdjson(reply, result, serializeReportSendExportRow);
  });

export const exportRiskMonthRoute = RouteBuilder.get("/supervision/risk/export")
  .docs(
    ExportDocs(
      "Export the month's risk pyramid as NDJSON",
      "One row per teacher, as the *Pirámide* tab shows the month (closed or computed today). Also needs `supervision.metrics`. 422 for a month after the current one. Writes `supervision.exported` before the first row.",
    ),
  )
  .can("supervision.export")
  .rateLimit(RATE_LIMITS.staff, RATE_LIMITS.supervisionExport)
  .query(z.object({ month: z.string().regex(RISK_MONTH).optional() }))
  .response(400, ErrorResponseSchema)
  .response(403, ErrorResponseSchema)
  .response(422, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    requireView(user, "supervision.metrics", request.url);
    const { month } = request.query;
    const result = await container.useCases.supervision.exports.risk.run({
      actorId: user.id,
      ...(month === undefined ? {} : { month }),
    });
    return sendNdjson(reply, result, (row) => serializeRiskExportRow(result.view.month, row));
  });
