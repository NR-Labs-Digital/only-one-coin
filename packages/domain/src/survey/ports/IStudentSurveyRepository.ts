import type { EnrollmentEmailContext } from "../../enrollment/EnrollmentEmailContextLookup.js";
import type { EmailNotification } from "../../notification/EmailNotification.js";
import type { SurveyAnswer, SurveyForm, SurveyMetricsResponseInput, SurveyRespondent, SurveyRuleField, SurveyRules } from "../studentSurvey.js";

/**
 * An enrollment in a module run whose survey window is one of the asked end
 * days: confirmed seat, live enrollment, run and class group, a class group in
 * progress or finished that is not a demo, and a teacher on the run.
 */
export interface SurveyCandidate {
  enrollmentId: string;
  studentId: string;
  classGroupId: string;
  classGroupModuleId: string;
  /** `YYYY-MM-DD`, the run's end day: names the window. */
  moduleEndsOn: string;
  teacherId: string;
  teacherName: string;
  module: number | null;
  fullCourse: boolean;
  courseName: string;
}

export interface PortalSurveyCandidate extends SurveyCandidate {
  answered: boolean;
}

export interface IStudentSurveyRepository {
  rules(): Promise<SurveyRules>;
  /** The newest version; null only when none was published. */
  currentForm(): Promise<SurveyForm | null>;
  /**
   * The chosen profile's candidates (`pickProfile`: an id not of the
   * account's reads as the default profile), with whether each was answered.
   */
  candidatesOfProfile(input: { userId: string; profileId: string | null; endDays: string[] }): Promise<PortalSurveyCandidate[]>;
  /**
   * One candidate of any profile the account reaches, and who the account is
   * to it: the student's own account, or the guardian's. Null when the
   * enrollment is not reachable or not a candidate.
   */
  candidateForAccount(input: {
    userId: string;
    enrollmentId: string;
    endDays: string[];
  }): Promise<(SurveyCandidate & { respondent: SurveyRespondent }) | null>;
  /** Refuses a second answer of the same window with `StudentSurveyAlreadyAnsweredError`. */
  saveAnswer(input: { formId: string; candidate: SurveyCandidate; respondent: SurveyRespondent; answer: SurveyAnswer }): Promise<void>;
  /** The candidates of the end days not answered yet — the invitation tick. */
  candidates(endDays: string[]): Promise<SurveyCandidate[]>;
  findEmailContext(params: { studentId: string; classGroupId: string }): Promise<EnrollmentEmailContext | null>;
  /** ON CONFLICT on the dedupe key: an e-mail already written is a no-op. Answers how many were new. */
  queue(emails: EmailNotification[]): Promise<number>;
  /** The answers whose window's end day falls in the month, of non-demo teachers, oldest version first. */
  monthResponses(month: string): Promise<SurveyMetricsResponseInput[]>;
  /**
   * Module runs with a confirmed seat, of a non-demo class group in progress,
   * with no end day — no window will open for them.
   */
  runsWithoutEndDay(): Promise<number>;
  updateRules(input: { actorId: string; rules: SurveyRules; changed: SurveyRuleField[] }): Promise<void>;
}
