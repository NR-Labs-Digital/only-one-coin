import { limaDayAndHour } from "../renewal/courseEndingRenewal.js";
import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import {
  SupervisionFormMissingError,
  SupervisionModuleRunNotSupervisableError,
  SupervisionNotFoundError,
} from "./errors.js";
import type { ISupervisionRepository } from "./ports/ISupervisionRepository.js";
import {
  changedSupervisionFields,
  normalizeSupervisionFields,
  type SupervisableModuleRun,
  type SupervisionFields,
  type SupervisionForm,
  type SupervisionRecord,
} from "./Supervision.js";

/**
 * The class supervision form (OOC-168). Who may call each is the route's
 * permission (`supervision.record_own`, `supervision.view_all`); the scope a
 * supervisor has over a single supervision — only her own, unless she also
 * reads or corrects everyone's — is checked here, never by a filter the
 * screen sends. The actor is always the session's user.
 */

type Clock = () => Date;

export class GetCurrentSupervisionFormUseCase extends BaseUseCase<void, SupervisionForm> {
  constructor(private readonly supervisions: ISupervisionRepository) {
    super();
  }

  async run(): Promise<SupervisionForm> {
    const form = await this.supervisions.currentForm();
    if (!form) throw new SupervisionFormMissingError();
    return form;
  }
}

/** The runs the session may record on: supervisable and assigned to her (OOC-169). */
export class ListSupervisableModuleRunsUseCase extends BaseUseCase<{ supervisorUserId: string }, SupervisableModuleRun[]> {
  constructor(private readonly supervisions: ISupervisionRepository) {
    super();
  }

  run(input: { supervisorUserId: string }): Promise<SupervisableModuleRun[]> {
    return this.supervisions.supervisableRuns(input.supervisorUserId);
  }
}

export interface RecordSupervisionInput {
  actorId: string;
  classGroupModuleId: string;
  fields: SupervisionFields;
}

export class RecordSupervisionUseCase extends BaseUseCase<RecordSupervisionInput, { id: string }> {
  constructor(
    private readonly supervisions: ISupervisionRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: RecordSupervisionInput): Promise<{ id: string }> {
    const form = await this.supervisions.currentForm();
    if (!form) throw new SupervisionFormMissingError();
    // Not assigned to the session is the same refusal as not supervisable (OOC-169).
    const run = await this.supervisions.supervisableRun(input.classGroupModuleId, input.actorId);
    if (!run) throw new SupervisionModuleRunNotSupervisableError();
    const fields = normalizeSupervisionFields(input.fields, form, limaDayAndHour(this.now()).day);
    return this.supervisions.create({ form, run, supervisorUserId: input.actorId, fields });
  }
}

export interface ListSupervisionsInput {
  /** Null = everyone's (`supervision.view_all`); otherwise the session's own. */
  supervisorUserId: string | null;
  page: number;
  pageSize: number;
}

export class ListSupervisionsUseCase extends BaseUseCase<
  ListSupervisionsInput,
  { items: SupervisionRecord[]; total: number }
> {
  constructor(private readonly supervisions: ISupervisionRepository) {
    super();
  }

  run(input: ListSupervisionsInput): Promise<{ items: SupervisionRecord[]; total: number }> {
    return this.supervisions.list(input);
  }
}

/** Another supervisor's supervision is the same 404 as a missing one. */
async function scopedRecord(
  supervisions: ISupervisionRepository,
  id: string,
  actorId: string,
  widened: boolean,
): Promise<SupervisionRecord> {
  const record = await supervisions.findById(id);
  if (!record || (!widened && record.supervisorUserId !== actorId)) throw new SupervisionNotFoundError();
  return record;
}

export class GetSupervisionUseCase extends BaseUseCase<
  { id: string; actorId: string; canViewAll: boolean },
  SupervisionRecord
> {
  constructor(private readonly supervisions: ISupervisionRepository) {
    super();
  }

  run(input: { id: string; actorId: string; canViewAll: boolean }): Promise<SupervisionRecord> {
    return scopedRecord(this.supervisions, input.id, input.actorId, input.canViewAll);
  }
}

export interface CorrectSupervisionInput {
  id: string;
  actorId: string;
  canEditAll: boolean;
  fields: SupervisionFields;
}

export class CorrectSupervisionUseCase extends BaseUseCase<CorrectSupervisionInput, void> {
  constructor(
    private readonly supervisions: ISupervisionRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: CorrectSupervisionInput): Promise<void> {
    const record = await scopedRecord(this.supervisions, input.id, input.actorId, input.canEditAll);
    // Checked against the version it was filled in with, not the one in force.
    const form = await this.supervisions.formById(record.formId);
    if (!form) throw new SupervisionFormMissingError();
    const fields = normalizeSupervisionFields(input.fields, form, limaDayAndHour(this.now()).day);
    const changed = changedSupervisionFields(record, fields);
    if (changed.length === 0) return;
    await this.supervisions.update({ id: record.id, actorId: input.actorId, fields, changed });
  }
}
