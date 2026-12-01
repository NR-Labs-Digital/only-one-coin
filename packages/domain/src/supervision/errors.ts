import { ConflictError } from "../shared/base/errors/ConflictError.js";
import { NotFoundError } from "../shared/base/errors/NotFoundError.js";
import { UnableToProcessEntryError } from "../shared/base/errors/UnableToProcessEntryError.js";

/** No such supervision — or one the session may not read (the same answer, OOC-168). */
export class SupervisionNotFoundError extends NotFoundError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.not_found", message: "The supervision does not exist.", ...params });
  }
}

/** No version of the supervision form was published (migration 0086 seeds one). */
export class SupervisionFormMissingError extends NotFoundError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.form_missing", message: "No supervision form version exists.", ...params });
  }
}

/** The module run is not in progress or finished, has no teacher, or does not exist. */
export class SupervisionModuleRunNotSupervisableError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.module_run_not_supervisable",
      message: "Only a module run with a teacher, in a class group in progress or finished, can be supervised.",
      ...params,
    });
  }
}

export class SupervisionSessionDateInFutureError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.session_date_in_future",
      message: "The class day cannot be after today in Lima.",
      path: "sessionDate",
      ...params,
    });
  }
}

/** The ratings are not exactly the criteria of the form version. */
export class SupervisionScoresMismatchError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.scores_mismatch",
      message: "Every criterion of the form version needs one rating, and nothing else.",
      path: "scores",
      ...params,
    });
  }
}

/** A field out of its range; `path` names it (`scores.A1` for a rating). */
export class SupervisionFieldInvalidError extends UnableToProcessEntryError {
  constructor(params: { path: string; cause?: unknown }) {
    super({ reason: "supervision.field_invalid", message: `Invalid value for ${params.path}.`, ...params });
  }
}

/** The supervisor already recorded this module run on this class day. */
export class SupervisionAlreadyRecordedError extends ConflictError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.already_recorded",
      message: "This supervisor already recorded this class on that day.",
      ...params,
    });
  }
}
