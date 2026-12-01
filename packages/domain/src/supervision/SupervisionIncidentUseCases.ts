import { languageKey } from "../catalog/courseLanguage.js";
import { limaDayAndHour } from "../renewal/courseEndingRenewal.js";
import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import {
  SupervisionIncidentNotFoundError,
  SupervisionIncidentTeacherNotEligibleError,
  SupervisionIncidentTypeLastError,
  SupervisionIncidentTypeNameTakenError,
  SupervisionIncidentTypeNotFoundError,
} from "./errors.js";
import {
  changedIncidentFields,
  changedIncidentTypeFields,
  normalizeIncidentFields,
  normalizeIncidentTypeFields,
  type IncidentFields,
  type IncidentFilter,
  type IncidentRecord,
  type IncidentSummary,
  type IncidentType,
  type IncidentTypeFields,
} from "./Incident.js";
import type { ISupervisionIncidentRepository } from "./ports/ISupervisionIncidentRepository.js";

/**
 * Supervision incidents and their types (OOC-173). Who may call each is the
 * route's permission; the scope over one incident — the recorder's own,
 * widened by the session's `view_all`/`edit_all` — is checked here, never by
 * a filter the screen sends. The actor is always the session's user.
 */

type Clock = () => Date;

// Types ------------------------------------------------------------------------

export class ListIncidentTypesUseCase extends BaseUseCase<void, IncidentType[]> {
  constructor(private readonly incidents: ISupervisionIncidentRepository) {
    super();
  }

  run(): Promise<IncidentType[]> {
    return this.incidents.types();
  }
}

export class CreateIncidentTypeUseCase extends BaseUseCase<{ actorId: string; fields: IncidentTypeFields }, { id: string }> {
  constructor(private readonly incidents: ISupervisionIncidentRepository) {
    super();
  }

  async run(input: { actorId: string; fields: IncidentTypeFields }): Promise<{ id: string }> {
    const fields = normalizeIncidentTypeFields(input.fields);
    const nameKey = languageKey(fields.name);
    if (await this.incidents.typeNameTaken(nameKey)) throw new SupervisionIncidentTypeNameTakenError();
    return this.incidents.createType({ actorId: input.actorId, fields, nameKey });
  }
}

/** Renaming or re-pointing a type applies from now on: incidents keep their frozen numbers. */
export class UpdateIncidentTypeUseCase extends BaseUseCase<
  { actorId: string; id: string; fields: IncidentTypeFields },
  void
> {
  constructor(private readonly incidents: ISupervisionIncidentRepository) {
    super();
  }

  async run(input: { actorId: string; id: string; fields: IncidentTypeFields }): Promise<void> {
    const current = await this.incidents.typeById(input.id);
    if (!current) throw new SupervisionIncidentTypeNotFoundError({ path: "id" });
    const fields = normalizeIncidentTypeFields(input.fields);
    const nameKey = languageKey(fields.name);
    if (await this.incidents.typeNameTaken(nameKey, input.id)) throw new SupervisionIncidentTypeNameTakenError();
    const changed = changedIncidentTypeFields(current, fields);
    if (changed.length === 0) return;
    await this.incidents.updateType({ actorId: input.actorId, id: input.id, fields, nameKey, changed });
  }
}

export class RetireIncidentTypeUseCase extends BaseUseCase<{ actorId: string; id: string }, void> {
  constructor(private readonly incidents: ISupervisionIncidentRepository) {
    super();
  }

  async run(input: { actorId: string; id: string }): Promise<void> {
    const current = await this.incidents.typeById(input.id);
    if (!current) throw new SupervisionIncidentTypeNotFoundError({ path: "id" });
    if ((await this.incidents.liveTypeCount()) <= 1) throw new SupervisionIncidentTypeLastError();
    await this.incidents.retireType({ actorId: input.actorId, id: input.id });
  }
}

// Incidents --------------------------------------------------------------------

async function liveType(incidents: ISupervisionIncidentRepository, id: string): Promise<IncidentType> {
  const type = await incidents.typeById(id);
  if (!type) throw new SupervisionIncidentTypeNotFoundError();
  return type;
}

/** Another recorder's incident is the same 404 as a missing one. */
async function scopedIncident(
  incidents: ISupervisionIncidentRepository,
  id: string,
  actorId: string,
  widened: boolean,
): Promise<IncidentRecord> {
  const record = await incidents.findById(id);
  if (!record || (!widened && record.recordedByUserId !== actorId)) throw new SupervisionIncidentNotFoundError();
  return record;
}

export class RecordIncidentUseCase extends BaseUseCase<{ actorId: string; fields: IncidentFields }, { id: string }> {
  constructor(
    private readonly incidents: ISupervisionIncidentRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { actorId: string; fields: IncidentFields }): Promise<{ id: string }> {
    const fields = normalizeIncidentFields(input.fields, limaDayAndHour(this.now()).day);
    const type = await liveType(this.incidents, fields.typeId);
    if (!(await this.incidents.activeTeacher(fields.teacherId))) throw new SupervisionIncidentTeacherNotEligibleError();
    return this.incidents.create({ actorId: input.actorId, fields, points: type.points, grave: type.grave });
  }
}

export class GetIncidentUseCase extends BaseUseCase<{ id: string; actorId: string; canViewAll: boolean }, IncidentRecord> {
  constructor(private readonly incidents: ISupervisionIncidentRepository) {
    super();
  }

  run(input: { id: string; actorId: string; canViewAll: boolean }): Promise<IncidentRecord> {
    return scopedIncident(this.incidents, input.id, input.actorId, input.canViewAll);
  }
}

/**
 * Corrects in place. A new type refreezes its numbers as the type is now; the
 * same type keeps the frozen ones. A teacher is checked only when it changes,
 * so an incident of a teacher who left the board can still be corrected.
 */
export class CorrectIncidentUseCase extends BaseUseCase<
  { id: string; actorId: string; canEditAll: boolean; fields: IncidentFields },
  void
> {
  constructor(
    private readonly incidents: ISupervisionIncidentRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { id: string; actorId: string; canEditAll: boolean; fields: IncidentFields }): Promise<void> {
    const record = await scopedIncident(this.incidents, input.id, input.actorId, input.canEditAll);
    const fields = normalizeIncidentFields(input.fields, limaDayAndHour(this.now()).day);
    const changed = changedIncidentFields(record, fields);
    if (changed.length === 0) return;
    let { points, grave } = record;
    if (changed.includes("typeId")) ({ points, grave } = await liveType(this.incidents, fields.typeId));
    if (changed.includes("teacherId") && !(await this.incidents.activeTeacher(fields.teacherId))) {
      throw new SupervisionIncidentTeacherNotEligibleError();
    }
    await this.incidents.update({ actorId: input.actorId, id: record.id, fields, points, grave, changed });
  }
}

export class RetireIncidentUseCase extends BaseUseCase<{ id: string; actorId: string; canEditAll: boolean }, void> {
  constructor(private readonly incidents: ISupervisionIncidentRepository) {
    super();
  }

  async run(input: { id: string; actorId: string; canEditAll: boolean }): Promise<void> {
    const record = await scopedIncident(this.incidents, input.id, input.actorId, input.canEditAll);
    await this.incidents.retire({ actorId: input.actorId, id: record.id });
  }
}

export class ListIncidentsUseCase extends BaseUseCase<
  IncidentFilter,
  { items: IncidentRecord[]; total: number; summary: IncidentSummary }
> {
  constructor(private readonly incidents: ISupervisionIncidentRepository) {
    super();
  }

  run(filter: IncidentFilter): Promise<{ items: IncidentRecord[]; total: number; summary: IncidentSummary }> {
    return this.incidents.list(filter);
  }
}
