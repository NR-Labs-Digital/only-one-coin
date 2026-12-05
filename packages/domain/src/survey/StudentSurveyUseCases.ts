import type { EmailNotification, Locale } from "../notification/EmailNotification.js";
import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import { SupervisionMetricsMonthInvalidError } from "../supervision/errors.js";
import { RISK_MONTH, limaMonth, previousMonth } from "../supervision/riskPyramid.js";
import { StudentSurveyFormMissingError, StudentSurveyNotOpenError, StudentSurveyOutdatedError } from "./errors.js";
import type { IStudentSurveyRepository } from "./ports/IStudentSurveyRepository.js";
import {
  changedSurveyRules,
  computeSurveyMetrics,
  normalizeSurveyAnswer,
  normalizeSurveyRules,
  openSurveyEndDays,
  surveyOpenEmails,
  surveyWindow,
  type SurveyForm,
  type SurveyMetricsMonth,
  type SurveyRules,
} from "./studentSurvey.js";

/**
 * The students' survey of their teacher (OOC-165). The portal reads and
 * answers by the session's account; the invitation is the hourly worker's; the
 * metrics and the settings are the supervision panel's (the route's
 * permission). No answer ever leaves with whose it is.
 */

type Clock = () => Date;

export interface PortalSurvey {
  enrollmentId: string;
  courseName: string;
  teacherName: string;
  module: number | null;
  fullCourse: boolean;
  closesAt: Date;
  answered: boolean;
}

export interface PortalSurveysView {
  /** Null when nothing is open: the screen has nothing to ask. */
  form: SurveyForm | null;
  surveys: PortalSurvey[];
}

export class ListPortalSurveysUseCase extends BaseUseCase<{ userId: string; profileId: string | null }, PortalSurveysView> {
  constructor(
    private readonly surveys: IStudentSurveyRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { userId: string; profileId: string | null }): Promise<PortalSurveysView> {
    const rules = await this.surveys.rules();
    const endDays = openSurveyEndDays(this.now(), rules);
    if (endDays.length === 0) return { form: null, surveys: [] };
    const candidates = await this.surveys.candidatesOfProfile({ ...input, endDays });
    if (candidates.length === 0) return { form: null, surveys: [] };
    return {
      form: await this.surveys.currentForm(),
      surveys: candidates.map((candidate) => ({
        enrollmentId: candidate.enrollmentId,
        courseName: candidate.courseName,
        teacherName: candidate.teacherName,
        module: candidate.module,
        fullCourse: candidate.fullCourse,
        closesAt: surveyWindow(candidate.moduleEndsOn, rules).closesAt,
        answered: candidate.answered,
      })),
    };
  }
}

export class SubmitSurveyAnswerUseCase extends BaseUseCase<
  { userId: string; enrollmentId: string; formVersion: string; scores: Record<string, unknown>; comment: unknown },
  void
> {
  constructor(
    private readonly surveys: IStudentSurveyRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: {
    userId: string;
    enrollmentId: string;
    formVersion: string;
    scores: Record<string, unknown>;
    comment: unknown;
  }): Promise<void> {
    const rules = await this.surveys.rules();
    const endDays = openSurveyEndDays(this.now(), rules);
    if (endDays.length === 0) throw new StudentSurveyNotOpenError();
    const candidate = await this.surveys.candidateForAccount({ userId: input.userId, enrollmentId: input.enrollmentId, endDays });
    if (!candidate) throw new StudentSurveyNotOpenError();
    const form = await this.surveys.currentForm();
    if (!form) throw new StudentSurveyFormMissingError();
    if (form.version !== input.formVersion) throw new StudentSurveyOutdatedError();
    const answer = normalizeSurveyAnswer(form, { scores: input.scores, comment: input.comment });
    const { respondent, ...run } = candidate;
    await this.surveys.saveAnswer({ formId: form.id, candidate: run, respondent, answer });
  }
}

/**
 * The hourly tick: every enrollment of an open window gets the invitation,
 * once per window and recipient (the dedupe key). A window the survey was
 * switched on in the middle of still invites — it stays open for hours.
 * Already answered (a guardian answering for a child) is not invited.
 */
export class SendSurveyInvitationsUseCase extends BaseUseCase<{ locale: Locale; now: Date }, { queued: number }> {
  constructor(
    private readonly surveys: IStudentSurveyRepository,
    private readonly surveyUrl: string,
  ) {
    super();
  }

  async run(input: { locale: Locale; now: Date }): Promise<{ queued: number }> {
    const rules = await this.surveys.rules();
    const endDays = openSurveyEndDays(input.now, rules);
    if (endDays.length === 0) return { queued: 0 };
    const emails: EmailNotification[] = [];
    for (const candidate of await this.surveys.candidates(endDays)) {
      const context = await this.surveys.findEmailContext({ studentId: candidate.studentId, classGroupId: candidate.classGroupId });
      if (!context) continue;
      emails.push(
        ...surveyOpenEmails(
          {
            ...context,
            enrollmentId: candidate.enrollmentId,
            classGroupModuleId: candidate.classGroupModuleId,
            moduleEndsOn: candidate.moduleEndsOn,
            teacherName: candidate.teacherName,
            closesAt: surveyWindow(candidate.moduleEndsOn, rules).closesAt,
            surveyUrl: this.surveyUrl,
          },
          input.locale,
        ),
      );
    }
    return { queued: emails.length === 0 ? 0 : await this.surveys.queue(emails) };
  }
}

export interface SurveyMetricsView extends SurveyMetricsMonth {
  month: string;
  enabled: boolean;
  runsWithoutEndDay: number;
}

/** The given month, or the previous one in Lima; refused when malformed or after the current one. */
function resolveMonth(month: string | undefined, now: Date): string {
  const current = limaMonth(now);
  const resolved = month ?? previousMonth(current);
  if (typeof resolved !== "string" || !RISK_MONTH.test(resolved) || resolved > current) {
    throw new SupervisionMetricsMonthInvalidError();
  }
  return resolved;
}

export class GetSurveyMetricsUseCase extends BaseUseCase<{ month?: string }, SurveyMetricsView> {
  constructor(
    private readonly surveys: IStudentSurveyRepository,
    private readonly now: Clock = () => new Date(),
  ) {
    super();
  }

  async run(input: { month?: string }): Promise<SurveyMetricsView> {
    const month = resolveMonth(input.month, this.now());
    const rules = await this.surveys.rules();
    const metrics = computeSurveyMetrics(await this.surveys.monthResponses(month));
    return { month, enabled: rules.enabled, runsWithoutEndDay: await this.surveys.runsWithoutEndDay(), ...metrics };
  }
}

export class GetSurveyRulesUseCase extends BaseUseCase<void, SurveyRules> {
  constructor(private readonly surveys: IStudentSurveyRepository) {
    super();
  }

  run(): Promise<SurveyRules> {
    return this.surveys.rules();
  }
}

export class UpdateSurveyRulesUseCase extends BaseUseCase<{ actorId: string; rules: SurveyRules }, SurveyRules> {
  constructor(private readonly surveys: IStudentSurveyRepository) {
    super();
  }

  async run(input: { actorId: string; rules: SurveyRules }): Promise<SurveyRules> {
    const rules = normalizeSurveyRules(input.rules);
    const changed = changedSurveyRules(await this.surveys.rules(), rules);
    if (changed.length > 0) await this.surveys.updateRules({ actorId: input.actorId, rules, changed });
    return rules;
  }
}
