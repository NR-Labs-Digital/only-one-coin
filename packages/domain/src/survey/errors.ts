import { ConflictError } from "../shared/base/errors/ConflictError.js";
import { NotFoundError } from "../shared/base/errors/NotFoundError.js";
import { UnableToProcessEntryError } from "../shared/base/errors/UnableToProcessEntryError.js";

/**
 * No open survey for that enrollment — not the account's, no confirmed seat,
 * the window closed or never opened (the same answer for all, OOC-165).
 */
export class StudentSurveyNotOpenError extends NotFoundError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "student_survey.not_open", message: "There is no open survey for that enrollment.", ...params });
  }
}

/** This enrollment already answered this window. */
export class StudentSurveyAlreadyAnsweredError extends ConflictError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "student_survey.already_answered", message: "The survey was already answered.", ...params });
  }
}

/** The version answered is not the one in force (the screen was open across a new version). */
export class StudentSurveyOutdatedError extends ConflictError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "student_survey.outdated_version", message: "The survey changed; reload it.", path: "formVersion", ...params });
  }
}

/** No version of the survey was published (migration 0099 seeds one). */
export class StudentSurveyFormMissingError extends NotFoundError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "student_survey.form_missing", message: "No survey version exists.", ...params });
  }
}

/** A rating or the comment out of range; `path` names it (`scores.A1`). */
export class StudentSurveyAnswerInvalidError extends UnableToProcessEntryError {
  constructor(params: { path: string; cause?: unknown }) {
    super({ reason: "student_survey.answer_invalid", message: `Invalid value for ${params.path}.`, ...params });
  }
}

/** A survey setting out of range; `path` names it. */
export class StudentSurveyRulesInvalidError extends UnableToProcessEntryError {
  constructor(params: { path: string; cause?: unknown }) {
    super({ reason: "student_survey.settings_invalid", message: `Invalid value for ${params.path}.`, ...params });
  }
}
