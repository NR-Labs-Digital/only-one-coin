import { SupervisionIncidentDateInFutureError, SupervisionIncidentFieldInvalidError } from "./errors.js";

/**
 * A supervision incident (OOC-173): a teacher's lapse outside the observed
 * class — "no responde comunicados", a late register — of a type from a list
 * coordination edits. The type's points and GRAVE mark are frozen on the
 * incident when it is recorded: changing a type applies from then on and
 * never rewrites past months (the client's answer of 01/12/2026). GRAVE is a
 * mark, not a number; the risk pyramid (OOC-214) reads both.
 */

export const MAX_INCIDENT_DESCRIPTION_LENGTH = 5000;
export const MAX_INCIDENT_TYPE_NAME_LENGTH = 200;
/** Guards against a typo on screen — not a business rule. */
export const MAX_INCIDENT_TYPE_POINTS = 100;
export const MAX_INCIDENT_TYPE_POSITION = 1000;

export interface IncidentType {
  id: string;
  /** Coordination's text, in Spanish: data, not a locale string. */
  name: string;
  points: number;
  grave: boolean;
  position: number;
}

export interface IncidentTypeFields {
  name: string;
  points: number;
  grave: boolean;
  position: number;
}

/** What the person fills in — the same body for recording and correcting. */
export interface IncidentFields {
  /** The day it happened, in Lima: the incident's month. */
  incidentDate: string;
  teacherId: string;
  typeId: string;
  /** ¿Qué pasó? */
  description: string;
}

export interface IncidentRecord extends IncidentFields {
  id: string;
  recordedByUserId: string;
  recordedByName: string | null;
  teacherName: string;
  /** The type's name today, even when the type was retired. */
  typeName: string;
  /** Frozen from the type when recorded, or when the type was changed. */
  points: number;
  grave: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface IncidentSummary {
  total: number;
  points: number;
  grave: number;
  byTeacher: { teacherId: string; teacherName: string; count: number; points: number; grave: number }[];
  byType: { typeId: string; typeName: string; count: number; points: number }[];
}

export interface IncidentFilter {
  /** Null = everyone's (`supervision.view_all`); otherwise the recorder's own. */
  recordedByUserId: string | null;
  teacherId?: string;
  typeId?: string;
  /** `YYYY-MM`: the incident day's month. */
  month?: string;
  page: number;
  pageSize: number;
}

const isIntegerIn = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max;

export function normalizeIncidentTypeFields(fields: IncidentTypeFields): IncidentTypeFields {
  const name = fields.name.trim().replace(/\s+/g, " ");
  if (name.length === 0 || name.length > MAX_INCIDENT_TYPE_NAME_LENGTH) {
    throw new SupervisionIncidentFieldInvalidError({ path: "name" });
  }
  // GRAVE is a mark, not a number (OOC-214): a GRAVE type carries no points.
  if (!isIntegerIn(fields.points, 0, MAX_INCIDENT_TYPE_POINTS) || (fields.grave && fields.points !== 0)) {
    throw new SupervisionIncidentFieldInvalidError({ path: "points" });
  }
  if (!isIntegerIn(fields.position, 0, MAX_INCIDENT_TYPE_POSITION)) {
    throw new SupervisionIncidentFieldInvalidError({ path: "position" });
  }
  return { name, points: fields.points, grave: fields.grave, position: fields.position };
}

/** Trims the description (1 to 5,000); the day cannot be after today in Lima. */
export function normalizeIncidentFields(fields: IncidentFields, today: string): IncidentFields {
  const description = fields.description.trim();
  if (description.length === 0 || description.length > MAX_INCIDENT_DESCRIPTION_LENGTH) {
    throw new SupervisionIncidentFieldInvalidError({ path: "description" });
  }
  if (fields.incidentDate > today) throw new SupervisionIncidentDateInFutureError();
  return { incidentDate: fields.incidentDate, teacherId: fields.teacherId, typeId: fields.typeId, description };
}

const INCIDENT_FIELDS: (keyof IncidentFields)[] = ["incidentDate", "teacherId", "typeId", "description"];

export function changedIncidentFields(before: IncidentFields, after: IncidentFields): (keyof IncidentFields)[] {
  return INCIDENT_FIELDS.filter((key) => before[key] !== after[key]);
}

const TYPE_FIELDS: (keyof IncidentTypeFields)[] = ["name", "points", "grave", "position"];

export function changedIncidentTypeFields(before: IncidentTypeFields, after: IncidentTypeFields): (keyof IncidentTypeFields)[] {
  return TYPE_FIELDS.filter((key) => before[key] !== after[key]);
}
