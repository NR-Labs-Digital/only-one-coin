import type { AgendaRun } from "../agenda.js";
import type { SupervisableModuleRun, SupervisionFields, SupervisionForm, SupervisionRecord } from "../Supervision.js";

/** Where class supervisions (OOC-168) live. Writes carry their audit entry in the same transaction. */
export interface ISupervisionRepository {
  /** The version in force: the newest. Null when none was ever published. */
  currentForm(): Promise<SupervisionForm | null>;
  formById(id: string): Promise<SupervisionForm | null>;
  /**
   * Module runs this supervisor can supervise now — supervisable and assigned
   * to her (OOC-169) — by teacher then class group code.
   */
  supervisableRuns(supervisorUserId: string): Promise<SupervisableModuleRun[]>;
  /** The run when it is supervisable and assigned to this supervisor; null otherwise. */
  supervisableRun(classGroupModuleId: string, supervisorUserId: string): Promise<SupervisableModuleRun | null>;
  /**
   * Row, ratings and `supervision.recorded` in one transaction. A second live
   * one for the same supervisor, run and day throws SupervisionAlreadyRecordedError.
   */
  create(input: {
    form: SupervisionForm;
    run: SupervisableModuleRun;
    supervisorUserId: string;
    fields: SupervisionFields;
  }): Promise<{ id: string }>;
  /** A live supervision; null when missing or retired. */
  findById(id: string): Promise<SupervisionRecord | null>;
  /** Row, ratings replaced, and `supervision.updated` with the changed field names, in one transaction. */
  update(input: { id: string; actorId: string; fields: SupervisionFields; changed: string[] }): Promise<void>;
  /**
   * Live supervisions, newest class day first; `supervisorUserId` null =
   * everyone's. `month` (`YYYY-MM`) is the class day's month (OOC-172).
   */
  list(input: {
    supervisorUserId: string | null;
    month?: string;
    teacherId?: string;
    page: number;
    pageSize: number;
  }): Promise<{ items: SupervisionRecord[]; total: number }>;
  /** The supervisor's day (OOC-172): assigned runs with a teacher in a running or finished class group; null = every supervisor's. */
  agendaRuns(supervisorUserId: string | null): Promise<AgendaRun[]>;
  /** The live supervisions of a class day; null = every supervisor's. */
  supervisionsOn(
    day: string,
    supervisorUserId: string | null,
  ): Promise<{ id: string; supervisorUserId: string; classGroupModuleId: string }[]>;
  /** The time blocks (`platform_settings.supervision_blocks`), as stored. */
  blocks(): Promise<string[]>;
  /** Stores the blocks with `supervision.settings_updated` in one transaction. */
  setBlocks(input: { actorId: string; blocks: string[] }): Promise<void>;
  /** Retires a live supervision (`deleted_at`) with `supervision.retired` in one transaction. */
  retire(input: { id: string; actorId: string }): Promise<void>;
  /** Active teachers of the board (not demo), by name — the history's filter. */
  teachers(): Promise<{ id: string; name: string }[]>;
}
