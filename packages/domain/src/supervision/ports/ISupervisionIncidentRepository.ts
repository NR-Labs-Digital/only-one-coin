import type {
  IncidentFields,
  IncidentFilter,
  IncidentRecord,
  IncidentSummary,
  IncidentType,
  IncidentTypeFields,
} from "../Incident.js";

/** Where supervision incidents and their types (OOC-173) live. Every write carries its audit entry in the same transaction. */
export interface ISupervisionIncidentRepository {
  /** Live types, by position then name. */
  types(): Promise<IncidentType[]>;
  /** A live type; null when missing or retired. */
  typeById(id: string): Promise<IncidentType | null>;
  /** Whether another live type (not `exceptId`) has this name key. */
  typeNameTaken(nameKey: string, exceptId?: string): Promise<boolean>;
  createType(input: { actorId: string; fields: IncidentTypeFields; nameKey: string }): Promise<{ id: string }>;
  updateType(input: {
    actorId: string;
    id: string;
    fields: IncidentTypeFields;
    nameKey: string;
    changed: string[];
  }): Promise<void>;
  retireType(input: { actorId: string; id: string }): Promise<void>;
  liveTypeCount(): Promise<number>;
  /** An active teacher of the board, not demo. */
  activeTeacher(id: string): Promise<boolean>;
  create(input: { actorId: string; fields: IncidentFields; points: number; grave: boolean }): Promise<{ id: string }>;
  /** A live incident; null when missing or retired. */
  findById(id: string): Promise<IncidentRecord | null>;
  update(input: {
    actorId: string;
    id: string;
    fields: IncidentFields;
    points: number;
    grave: boolean;
    changed: string[];
  }): Promise<void>;
  retire(input: { actorId: string; id: string }): Promise<void>;
  /** Live incidents, newest day first; the summary covers the whole filter, not the page. */
  list(filter: IncidentFilter): Promise<{ items: IncidentRecord[]; total: number; summary: IncidentSummary }>;
}
