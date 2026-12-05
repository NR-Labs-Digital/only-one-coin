/*
 * Every automatic e-mail the platform has or plans to have (OOC-87) — one
 * copy, read by `apps/api` (through `EmailTemplateKey`, which must be exactly
 * the entries emitted today) and by `apps/app` (the e-mail screens, through
 * the `@ooc/domain/email-catalog` subpath).
 *
 * Imported raw by the Next.js build, so it stays self-contained: no
 * dependency, no relative import.
 *
 * The key is a code; the screen translates it (CLAUDE.md §4), and
 * `apps/app/src/lib/backoffice/email-catalog.test.ts` fails when a locale is
 * missing one.
 */

/**
 * The domain events the student's e-mails hang off, in the order they happen
 * — the journey screen's spine and the catalog's order.
 */
export const EMAIL_STAGES = ["submitted", "payment_pending", "payment_settled", "access", "grades", "documents"] as const;

export type EmailStage = (typeof EMAIL_STAGES)[number];

/**
 * Who the template is written to. `staff` is internal: nobody outside the
 * institution receives it. `teacher` goes to a teacher's personal e-mail
 * (OOC-177), never to a student. A minor's guardian gets a copy of the enrollment
 * e-mails (`enrollmentRecipients`), but none is written to the guardian.
 */
export const EMAIL_AUDIENCES = ["student", "staff", "teacher"] as const;

export type EmailAudience = (typeof EMAIL_AUDIENCES)[number];

interface EmailCatalogEntry {
  audience: EmailAudience;
  /**
   * The step of the student's journey it leaves because of. Null for what is
   * not a step of it: account security, and anything sent to staff.
   */
  stage: EmailStage | null;
  /** Fires only when the case takes that turn — a branch, not a step everybody walks. */
  conditional: boolean;
  /**
   * Whether the platform writes it to the outbox today. False is a template
   * the rules describe (`docs/DOCUMENTOS-E-CERTIFICADOS.md` §4,
   * `docs/REGRAS-NEGOCIO.md` §5) and nothing sends yet.
   */
  emitted: boolean;
}

export const EMAIL_CATALOG = {
  enrollment_received: { audience: "student", stage: "submitted", conditional: false, emitted: true },
  /* The receipt pipeline sent it to a person: screening signal, or a yellow
     or red traffic light. */
  payment_under_review: { audience: "student", stage: "payment_pending", conditional: true, emitted: true },
  payment_approved: { audience: "student", stage: "payment_settled", conditional: false, emitted: true },
  payment_rejected: { audience: "student", stage: "payment_settled", conditional: true, emitted: true },
  /* A lot (OOC-158): several enrollments paid with one receipt. The same four
     moments as the single enrollment, one e-mail per address listing its
     enrollments of the lot. */
  lot_enrollment_received: { audience: "student", stage: "submitted", conditional: true, emitted: true },
  lot_payment_under_review: { audience: "student", stage: "payment_pending", conditional: true, emitted: true },
  lot_payment_approved: { audience: "student", stage: "payment_settled", conditional: true, emitted: true },
  lot_payment_rejected: { audience: "student", stage: "payment_settled", conditional: true, emitted: true },
  /* A paid procedure's money (OOC-83): the same three moments, without the
     seat the enrollment's wording talks about. */
  procedure_payment_under_review: { audience: "student", stage: "payment_pending", conditional: true, emitted: true },
  procedure_payment_approved: { audience: "student", stage: "payment_settled", conditional: true, emitted: true },
  procedure_payment_rejected: { audience: "student", stage: "payment_settled", conditional: true, emitted: true },
  /* A monthly module bought from the portal (OOC-86): the same three moments,
     about the module's class and never the seat. */
  monthly_payment_under_review: { audience: "student", stage: "payment_pending", conditional: true, emitted: true },
  monthly_payment_approved: { audience: "student", stage: "payment_settled", conditional: true, emitted: true },
  monthly_payment_rejected: { audience: "student", stage: "payment_settled", conditional: true, emitted: true },
  /* Progression took a monthly student into a module nobody bought (OOC-86):
     the class stays closed until it is bought and approved. Never a debt. */
  monthly_module_due: { audience: "student", stage: "access", conditional: true, emitted: true },
  /* A frozen enrollment (OOC-84): 1, 3 and 6 months after the freeze, then
     silence — never removal. */
  enrollment_freeze_reengagement: { audience: "student", stage: "access", conditional: true, emitted: true },
  /* Seven days before the class group ends (OOC-53): an invitation to keep
     studying. Generic — the catalog names no next course of a course. */
  course_ending_renewal: { audience: "student", stage: "access", conditional: false, emitted: true },
  /* The survey of the teacher (OOC-165): its window opened, days before
     the module run ends. */
  student_survey_open: { audience: "student", stage: "grades", conditional: false, emitted: true },
  /* The first approval opens the portal account. */
  portal_credentials: { audience: "student", stage: "access", conditional: false, emitted: true },
  /* The Classroom invitation, three days before the class group starts
     (`docs/REGRAS-NEGOCIO.md` §5, step 9 — two days in one FAQ, §11). */
  class_access_ready: { audience: "student", stage: "access", conditional: false, emitted: false },
  /* The teacher posted the final grade (OOC-38): the grade, or DA when the
     final exam was not sat. Sent the moment it is posted — in review until
     coordination confirms the register (OOC-180). */
  grade_posted: { audience: "student", stage: "grades", conditional: false, emitted: true },
  grade_did_not_sit: { audience: "student", stage: "grades", conditional: true, emitted: true },
  /* The academic supervision corrected a posted grade (OOC-102): the new
     grade, or DA. Sent with the correction. */
  grade_corrected: { audience: "student", stage: "grades", conditional: true, emitted: true },
  grade_corrected_did_not_sit: { audience: "student", stage: "grades", conditional: true, emitted: true },
  /* The teacher changed a grade while the register was theirs (OOC-180):
     the new grade, or DA, still in review. */
  grade_updated: { audience: "student", stage: "grades", conditional: true, emitted: true },
  grade_updated_did_not_sit: { audience: "student", stage: "grades", conditional: true, emitted: true },
  /* Coordination confirmed the register (OOC-180): the grade, or DA, is official. */
  grade_official: { audience: "student", stage: "grades", conditional: false, emitted: true },
  grade_official_did_not_sit: { audience: "student", stage: "grades", conditional: true, emitted: true },
  enrollment_certificate_issued: { audience: "student", stage: "documents", conditional: true, emitted: true },
  certificate_issued: { audience: "student", stage: "documents", conditional: false, emitted: true },

  /* The copy of a complaints book sheet (OOC-63), sent to whoever filed it —
     the regulation says the consumer receives it. Not a step of the
     student's journey: anybody files, student or not. */
  complaint_filed: { audience: "student", stage: null, conditional: false, emitted: true },
  /* The company's answer to a sheet (OOC-58), to the same address. */
  complaint_answered: { audience: "student", stage: null, conditional: false, emitted: true },
  email_verification_code: { audience: "student", stage: null, conditional: false, emitted: true },
  portal_password_reset: { audience: "student", stage: null, conditional: true, emitted: true },
  /* The monthly supervision report (OOC-177), the PDF attached, to the
     teacher's personal e-mail — sent by the supervision coordination. */
  supervision_report: { audience: "teacher", stage: null, conditional: false, emitted: true },
  /* A class group crossed the almost-full threshold (OOC-216), to every
     live account whose cargo holds `catalog.almost_full_alerts` — the first
     operational e-mail to the team (the 28/10/2026 "no staff e-mails"
     decision, reversed at the client's request). Once per class group. */
  class_group_almost_full: { audience: "staff", stage: null, conditional: true, emitted: true },
  staff_invite: { audience: "staff", stage: null, conditional: false, emitted: true },
  staff_password_reset: { audience: "staff", stage: null, conditional: true, emitted: true },
  staff_mfa_code: { audience: "staff", stage: null, conditional: false, emitted: true },
} as const satisfies Record<string, EmailCatalogEntry>;

export type EmailCatalogKey = keyof typeof EMAIL_CATALOG;

export const EMAIL_CATALOG_KEYS = Object.keys(EMAIL_CATALOG) as EmailCatalogKey[];

/** The entries the platform sends today — what `EmailTemplateKey` must equal. */
export type EmittedEmailKey = {
  [K in EmailCatalogKey]: (typeof EMAIL_CATALOG)[K]["emitted"] extends true ? K : never;
}[EmailCatalogKey];

/*
 * The e-mails whose words the backoffice can edit (OOC-60): the student's
 * automatic e-mails sent today. Left out on purpose: what staff receives (the
 * second-factor code, the invitation, the password reset), and the student's
 * security messages — the checkout's verification code and the portal's
 * password reset. A security e-mail people rewrite from a screen is one a
 * phishing message can imitate word for word, and its wording is not what
 * anybody asked to change.
 */
const NOT_EDITABLE = ["email_verification_code", "portal_password_reset"] as const;

export type EditableEmailKey = Exclude<
  { [K in EmittedEmailKey]: (typeof EMAIL_CATALOG)[K]["audience"] extends "student" ? K : never }[EmittedEmailKey],
  (typeof NOT_EDITABLE)[number]
>;

export const EDITABLE_EMAIL_KEYS = EMAIL_CATALOG_KEYS.filter(
  (key): key is EditableEmailKey => {
    const entry: EmailCatalogEntry = EMAIL_CATALOG[key];
    return entry.emitted && entry.audience === "student" && !(NOT_EDITABLE as readonly string[]).includes(key);
  },
);

export function isEditableEmailKey(key: string): key is EditableEmailKey {
  return (EDITABLE_EMAIL_KEYS as string[]).includes(key);
}
