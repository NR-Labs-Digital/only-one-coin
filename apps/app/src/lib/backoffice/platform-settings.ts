import { apiFetch } from './api-client'

/**
 * Every number the platform runs on that the backoffice may change without a
 * deploy (OOC-41) — what `GET /settings` returns. Every screen that applies
 * one of these rules reads it from here, never from a constant in the code.
 */
export interface PlatformSettings {
  /** Minutes the public checkout holds a seat while the person goes off to pay. */
  checkoutHoldMinutes: number
  /** How far ABOVE the frozen price a receipt may land and still be green — never below (CLAUDE.md §1). */
  receiptAmountToleranceCents: number
  /** Below this percentage of the frozen price, rejection is suggested to the reviewer. */
  receiptRejectBelowPercent: number
  /** Days from receipt to decision: what the checkout promises and what Payments works to. */
  reviewWindowDays: number
  /** Below this confidence (whole percent) a field the OCR read is flagged to the reviewer. */
  ocrLowConfidencePercent: number
  /** Minimum final grade on the 0–20 scale (`docs/REGRAS-NEGOCIO.md` §3). */
  passingGrade: number
  /** Business days to issue the free certificate after a class group ends. */
  certificateDeadlineBusinessDays: number
  /** How early a teacher's contract starts showing as expiring. */
  contractAlertDays: number
  /** Hours after the module's end date to send the grade register before it is out of time (OOC-180). */
  gradeSubmissionHours: number
  /** Business days to answer a complaints book sheet (OOC-58), Monday to Friday in Lima. */
  complaintResponseBusinessDays: number
  /**
   * Moving a student on to the next module asks for the pass mark (OOC-156).
   * Coordination may still advance below it, with a reason.
   */
  progressionRequiresPassingGrade: boolean
  /** How many teachers may share one Classroom account at a time (OOC-196). */
  classroomAccountMaxTeachers: number
  /**
   * A class group is almost full once the seats it holds reach this
   * percentage of its capacity (OOC-216): the team is e-mailed once and the
   * panel marks it.
   */
  classGroupAlmostFullPercent: number
}

/**
 * The settings `apps/api` enforces, read on the server. Null when the API
 * cannot be reached or refuses the session — a screen then says it could not
 * load rather than inventing a value that looks real.
 */
export async function getPlatformSettings(): Promise<PlatformSettings | null> {
  try {
    const response = await apiFetch('/api/v1/settings')
    if (!response.ok) return null
    return (await response.json()) as PlatformSettings
  } catch {
    return null
  }
}

/**
 * The constancia's price in force (OOC-83) — a versioned price since then, read
 * from `GET /procedure-prices` and no longer one of the settings. Null when the
 * read fails or no price is set: the screen says so, never a number of its own.
 */
export async function getConstanciaFeeCents(): Promise<number | null> {
  try {
    const response = await apiFetch('/api/v1/procedure-prices')
    if (!response.ok) return null
    const { items } = (await response.json()) as { items: { kind: string; amountCents: number }[] }
    return items.find((item) => item.kind === 'enrollment_certificate')?.amountCents ?? null
  } catch {
    return null
  }
}
