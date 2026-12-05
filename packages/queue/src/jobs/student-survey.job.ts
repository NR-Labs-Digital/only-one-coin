export const STUDENT_SURVEY_QUEUE = "student-survey";

/**
 * How often the open survey windows are looked at for the invitation e-mail
 * (OOC-165). Hourly, so a window opening at 09:00 Lima invites within the
 * hour; a tick with the survey off, or no window open, reads one row.
 */
export const STUDENT_SURVEY_EVERY_MS = 60 * 60 * 1000;
