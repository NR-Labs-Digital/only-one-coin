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

/** The account does not exist, is not live staff, or its cargo lacks `supervision.record_own` (OOC-169). */
export class SupervisionSupervisorNotEligibleError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.supervisor_not_eligible",
      message: "Only a live staff account whose cargo records supervisions can be assigned.",
      path: "supervisorUserId",
      ...params,
    });
  }
}

/** The module run is retired, or its class group is closed, retired, erased or demo (OOC-169). */
export class SupervisionModuleRunNotAssignableError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.module_run_not_assignable",
      message: "Only a live module run of a class group that is not closed can be assigned.",
      path: "add",
      ...params,
    });
  }
}

/** The time blocks are empty, too many, or not `HH:MM` (OOC-172). */
export class SupervisionBlocksInvalidError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.blocks_invalid",
      message: "The time blocks need one to 24 times, each as HH:MM.",
      path: "blocks",
      ...params,
    });
  }
}

// Supervision incidents (OOC-173) ---------------------------------------------

/** No such incident — or one the session may not read (the same answer). */
export class SupervisionIncidentNotFoundError extends NotFoundError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.incident_not_found", message: "The incident does not exist.", ...params });
  }
}

/** The incident type does not exist or was retired. */
export class SupervisionIncidentTypeNotFoundError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.incident_type_not_found", message: "The incident type does not exist.", path: "typeId", ...params });
  }
}

/** Another live type has the same name, ignoring case, accents and spaces. */
export class SupervisionIncidentTypeNameTakenError extends ConflictError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.incident_type_name_taken", message: "Another incident type has this name.", path: "name", ...params });
  }
}

/** The last live type cannot be retired: recording would have no type to pick. */
export class SupervisionIncidentTypeLastError extends ConflictError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.incident_type_last", message: "At least one incident type must stay.", ...params });
  }
}

/** The teacher is not active on the board (or is a demo one). */
export class SupervisionIncidentTeacherNotEligibleError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.incident_teacher_not_eligible",
      message: "Only an active teacher of the board can be named.",
      path: "teacherId",
      ...params,
    });
  }
}

/** A field out of range; `path` names it. */
export class SupervisionIncidentFieldInvalidError extends UnableToProcessEntryError {
  constructor(params: { path: string; cause?: unknown }) {
    super({ reason: "supervision.incident_field_invalid", message: `Invalid value for ${params.path}.`, ...params });
  }
}

export class SupervisionIncidentDateInFutureError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.incident_date_in_future",
      message: "The incident day cannot be after today in Lima.",
      path: "incidentDate",
      ...params,
    });
  }
}

// Risk pyramid (OOC-214) ------------------------------------------------------

/** A risk parameter out of its range, or low < medium < high broken; `path` names it. */
export class SupervisionRiskRulesInvalidError extends UnableToProcessEntryError {
  constructor(params: { path: string; cause?: unknown }) {
    super({ reason: "supervision.risk_rules_invalid", message: `Invalid risk rule ${params.path}.`, ...params });
  }
}

/** The month is not `YYYY-MM`. */
export class SupervisionRiskMonthInvalidError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.risk_month_invalid", message: "The month must be YYYY-MM.", path: "month", ...params });
  }
}

/** The month cannot be closed yet (it has not ended in Lima). */
export class SupervisionRiskMonthNotClosableError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.risk_month_not_closable", message: "This month cannot be closed.", ...params });
  }
}

/** The month is already closed: its levels are frozen. */
export class SupervisionRiskMonthClosedError extends ConflictError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.risk_month_closed", message: "This month is already closed.", ...params });
  }
}

/** The teacher has no supervision or incident in the month. */
export class SupervisionRiskTeacherNotInMonthError extends NotFoundError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({
      reason: "supervision.risk_teacher_not_in_month",
      message: "The teacher has no supervision or incident in this month.",
      ...params,
    });
  }
}

/** A field of an adjustment out of range; `path` names it. */
export class SupervisionRiskFieldInvalidError extends UnableToProcessEntryError {
  constructor(params: { path: string; cause?: unknown }) {
    super({ reason: "supervision.risk_field_invalid", message: `Invalid value for ${params.path}.`, ...params });
  }
}

// Teacher reports (OOC-174)

/** A report topic field is out of its rules (name, keywords, position). */
export class SupervisionReportTopicFieldInvalidError extends UnableToProcessEntryError {
  constructor(params: { path: string; cause?: unknown }) {
    super({ reason: "supervision_report_topic.field_invalid", message: `Invalid value for ${params.path}.`, ...params });
  }
}

/** The month is not `YYYY-MM`, or is after the current one in Lima. */
export class SupervisionReportMonthInvalidError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision_report.month_invalid", message: "The month is invalid.", path: "month", ...params });
  }
}

/** Reports are generated for a month that has ended in Lima; the current one is still being supervised. */
export class SupervisionReportMonthOpenError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision_report.month_open", message: "Reports are generated for a month that has ended.", path: "month", ...params });
  }
}

/** The teacher has no report that month. */
export class SupervisionReportNotFoundError extends NotFoundError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision_report.not_found", message: "The report does not exist.", ...params });
  }
}

/** Remaking would print nothing: no supervision of the month has written feedback left. */
export class SupervisionReportEmptyError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision_report.empty", message: "No supervision with written feedback is left for this report.", ...params });
  }
}

/** No such live report topic. */
export class SupervisionReportTopicNotFoundError extends NotFoundError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision_report_topic.not_found", message: "The report topic does not exist.", path: "id", ...params });
  }
}

/** Another live topic has the same name, ignoring case, accents and spaces. */
export class SupervisionReportTopicNameTakenError extends ConflictError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision_report_topic.name_taken", message: "Another report topic has this name.", path: "name", ...params });
  }
}

/** The last live topic cannot be retired: the summary would have no theme. */
export class SupervisionReportTopicLastError extends ConflictError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision_report_topic.last", message: "At least one report topic must stay.", ...params });
  }
}

// Supervision metrics (OOC-175) -----------------------------------------------

/** The month is not `YYYY-MM`, or is after the current one in Lima. */
export class SupervisionMetricsMonthInvalidError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision.metrics_month_invalid", message: "The month is invalid.", path: "month", ...params });
  }
}

/** A metrics setting out of its range; `path` names it. */
export class SupervisionMetricsSettingsInvalidError extends UnableToProcessEntryError {
  constructor(params: { path: string; cause?: unknown }) {
    super({ reason: "supervision.metrics_settings_invalid", message: `Invalid value for ${params.path}.`, ...params });
  }
}

/** A field of the month's analysis is not text or is longer than 5000 characters; `path` names it. */
export class SupervisionMetricsAnalysisInvalidError extends UnableToProcessEntryError {
  constructor(params: { path: string; cause?: unknown }) {
    super({ reason: "supervision.metrics_analysis_invalid", message: `Invalid value for ${params.path}.`, ...params });
  }
}

/** That version already went to that address, and did not bounce (OOC-177). */
export class SupervisionReportAlreadySentError extends ConflictError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision_report.already_sent", message: "This report was already sent to this address.", ...params });
  }
}

/** The teacher's file has no personal e-mail to send the report to (OOC-177). */
export class SupervisionReportTeacherWithoutEmailError extends UnableToProcessEntryError {
  constructor(params?: { path?: string; cause?: unknown }) {
    super({ reason: "supervision_report.teacher_without_email", message: "The teacher has no personal e-mail.", ...params });
  }
}
