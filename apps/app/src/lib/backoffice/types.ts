/**
 * Domain shapes for the backoffice UI (mockup phase).
 *
 * Same naming as the future database rows (CLAUDE.md §4 glossary, §5
 * architecture), so swapping the mock source for real API calls should not
 * touch a component. Money is integer cents; timestamps are ISO 8601 UTC and
 * rendered in America/Lima. No human-facing copy lives here — every enum is
 * resolved to text through the `bo` i18n namespace.
 */

import type { EmailAudience, EmailCatalogKey, EmailStage } from '@ooc/domain/email-catalog'
import type { LandingCourseKey } from '@ooc/domain/landing-course-keys'
import type { ClassroomLink } from '@/lib/backoffice/class-links'
import type { EnrollmentSource } from '@/lib/enrollment/types'
import type {
  DocumentStatus,
  DocumentType,
  EnrollmentStatus,
  NationalIdType,
  PaymentMethod,
  PaymentRail,
  PaymentStatus,
  SeatStatus,
} from '@/lib/portal/types'

/**
 * TODO(content-bug): everything is online (CLAUDE.md §1) — the portal already
 * dropped this field, and the backoffice screens/mock rows still carrying
 * `in_person`/`hybrid` should drop it too. Kept local here until that sweep.
 */
export type ClassModality = 'online' | 'in_person' | 'hybrid'

export type {
  DocumentStatus,
  DocumentType,
  EnrollmentStatus,
  NationalIdType,
  PaymentMethod,
  PaymentRail,
  PaymentStatus,
  SeatStatus,
}

/**
 * Panel cargos (owner's map, 07/09/2026 — see `permissions.ts` for what each
 * one opens). `master` is the platform owners' cargo, restricted to their
 * e-mail domain (`canHoldMaster`).
 */
export type StaffRole =
  | 'master'
  | 'admin'
  | 'analyst'
  | 'enrollment_supervisor'
  | 'academic_supervisor'
  | 'academic_assistant'
  | 'teacher'
  | 'sales'
  | 'support'
  | 'billing'
  /** An account on a cargo administration created in Equipo (OOC-183). */
  | 'custom'

export interface StaffUser {
  id: string
  firstName: string
  lastName: string
  email: string
  role: StaffRole
  /**
   * The teacher record behind the account, when the role is `teacher`. This is
   * what scopes the panel to their own class groups — read from the
   * authenticated user's row on every sensitive request, never from anything
   * the client sends (CLAUDE.md §8).
   */
  teacherId: string | null
  /**
   * True while the linked teacher file waits for the teacher's own onboarding
   * (OOC-103) — the docente portal opens on that form instead of its screens.
   * Optional because an API from before it does not send it: absent is false.
   */
  teacherOnboardingPending?: boolean
  /**
   * What the account's cargo can do (OOC-183), as `apps/api` reads it — every
   * gate of `lib/backoffice/permissions.ts` reads this, never `role`.
   */
  permissions: readonly string[]
  /** The cargo's name, for an account on one created in Equipo; null otherwise. */
  profileName: string | null
  /**
   * A live demo's teacher account (OOC-221): the docente portal shows it every
   * section. Optional because an API from before it does not send it.
   */
  isDemo?: boolean
}

/**
 * Whether the account still opens the panel. Never a delete: whoever approved a
 * payment or signed a grade stays pointed at by those rows (CLAUDE.md §6), so
 * somebody who leaves loses the door, not the record.
 *
 * `invited` sits before `active`: the row exists — a cargo was decided and an
 * invite link was generated for it — but nobody has signed in yet, because
 * nobody outside the person invited holds the password (CLAUDE.md §8, "a
 * panel that shows somebody else's password is a panel that has it").
 */
export type StaffStatus = 'active' | 'invited' | 'inactive'

/**
 * One row of the team directory — an account that opens the backoffice, and the
 * cargo it opens it with.
 *
 * The `role` is shown here and changed from here, but it is never a field on a
 * form that writes the user: the only way it moves is the dedicated promotion
 * usecase, admin-only and behind fresh re-authentication (CLAUDE.md §8). The
 * screen is where the decision is taken, `apps/api` is where it is allowed.
 */
export interface StaffMemberRow {
  id: string
  firstName: string
  lastName: string
  email: string
  role: StaffRole
  /** The cargo created in Equipo, for a `custom` account or invite (OOC-183). */
  profileId: string | null
  profileName: string | null
  /** Whether the cargo must sign in with the second factor, as the API reads it. */
  mfaRequired: boolean
  status: StaffStatus
  /**
   * The teacher record behind the account, when the cargo is `teacher` — the
   * same link `StaffUser` carries, and what scopes the panel to their own class
   * groups. An account is given to somebody already on the roster: the person
   * is registered in Docentes first, exactly like a manual enrollment only acts
   * on a student who already exists (CLAUDE.md §1).
   */
  teacherId: string | null
  /**
   * Whether the second factor is on (`twoFactorEnabled`, OOC-29). Required for
   * `master`, `admin` and `billing` (CLAUDE.md §8) — apps/api refuses those
   * cargos everywhere until it is on, so a pending one is an account that has
   * not signed in since. Enrolling it is the account owner's own action, by a
   * code e-mailed to them; nobody enrolls it for them.
   */
  mfaEnrolled: boolean
  /** ISO date the account was opened — the day the invite was completed. */
  joinedAt: string
  /** Last sign-in to the panel; null while the account has never been used. */
  lastAccessAt: string | null
  /**
   * The pending invite's one-time token, while `status` is `invited`. Null the
   * rest of the time: an active or inactive account has nothing left to
   * complete, and this is not a credential to keep lying around.
   */
  inviteToken: string | null
  /** When the invite link stops working. Null outside `invited`. */
  inviteExpiresAt: string | null
}

/**
 * A teacher file a `teacher` invite can be opened for (OOC-79): on the roster,
 * with no panel account and no invite already open. Name and e-mail fill the
 * invite form; the API checks the same rules again when it is sent.
 */
export interface InvitableTeacher {
  id: string
  firstName: string
  lastName: string
  email: string
}

/**
 * One line of the cargo ledger: every change of `role`, and the alta that gave
 * the account its first one. Append-only in the database — no grant of UPDATE
 * or DELETE, not even for admin (CLAUDE.md §8) — so this is read, never edited.
 *
 * `fromRole` is null on the alta: there was no cargo before it.
 */
export interface StaffRoleChange {
  id: string
  at: string
  /** Whose cargo moved. */
  memberId: string
  memberName: string
  fromRole: StaffRole | null
  toRole: StaffRole
  /** Names of the cargos created in Equipo, when a side is `custom` (OOC-183). */
  fromProfileName: string | null
  toProfileName: string | null
  /** Who signed it off. */
  actorName: string
  actorRole: StaffRole
  actorProfileName: string | null
}

/**
 * Derived by `apps/api` from the student's seats, not a stored column
 * (OOC-116): `active` = a current enrollment (confirmed seat in a class group
 * enrolling or in progress), `former` = confirmed seats, none current,
 * `under_review` = only a reserved seat (pickers only — Payments settles it),
 * `no_enrollment` = nothing confirmed or reserved.
 */
export type StudentStatus = 'active' | 'former' | 'under_review' | 'no_enrollment'

export type GuardianRelationship = 'mother' | 'father' | 'legal_guardian'

export interface GuardianSummary {
  firstName: string
  lastName: string
  relationship: GuardianRelationship
  nationalIdType: NationalIdType
  nationalId: string
  email: string
  phone: string
  /** Ley 29733 consent record — CLAUDE.md §8. Null = consent still missing. */
  consent: { version: string; acceptedAt: string; ip: string } | null
}

/** One row of the student list. */
export interface StudentRow {
  id: string
  firstName: string
  lastName: string
  nationalIdType: NationalIdType
  nationalId: string
  email: string
  phone: string
  birthDate: string
  isMinor: boolean
  status: StudentStatus
  /** ISO 3166-1 alpha-2 country, as declared at enrollment. */
  country: string
  /** First-level division — `departamento` in Peru. Null where we don't map one. */
  region: string | null
  city: string
  activeCourses: number
  totalEnrollments: number
  createdAt: string
  lastActivityAt: string
}

/**
 * One enrollment in the student file — course + money + seat, in one row.
 * Every seat the person ever opened, including one still waiting on money and
 * one handed back after a refused payment (OOC-73): the file is the person's
 * history, unlike the ledger, which lists confirmed seats only.
 */
export interface EnrollmentHistoryItem {
  id: string
  /** Tracking code the student quotes on the phone. */
  code: string
  status: EnrollmentStatus
  seatStatus: SeatStatus
  /** OOC-84: active, frozen or completed — derived by the API. Optional: an API from before it sends none. */
  academicStatus?: AcademicStatus | null
  createdAt: string
  courseName: string
  classGroupName: string
  teacherName: string
  academicPeriodName: string
  planName: string
  /** Frozen price version at enrollment time (CLAUDE.md §5). */
  planPriceId: string
  amountCents: number
  currency: 'PEN'
  /** The payment that speaks for the seat now; null when none was written. */
  paymentId: string | null
  paymentStatus: PaymentStatus
  paymentMethod: PaymentMethod
  /**
   * Free text naming the method when it is `other` — what the operator wrote,
   * and the only label that row has. Null on every rail.
   */
  paymentMethodDetail: string | null
  operationNumber: string | null
  /** When the payment was credited — null until it is approved. */
  paidAt: string | null
}

/**
 * Append-only audit trail (CLAUDE.md §8), as the student file reads it
 * (OOC-75). The union is what `GET /students/:id/activity` can answer — one
 * per `audit_log` action the tab shows (`student.registered`,
 * `payment.approved`…), never the stored name itself.
 */
export type AuditAction =
  | 'student_registered'
  | 'student_updated'
  | 'guardian_added'
  | 'guardian_updated'
  | 'guardian_consent_accepted'
  | 'student_phone_self_updated'
  | 'enrollment_created'
  | 'payment_approved'
  | 'payment_rejected'
  | 'receipt_viewed'

/** Student and guardian data fields, as shown in the file — used by the audit trail. */
export type StudentField =
  | 'first_name'
  | 'last_name'
  | 'id_type'
  | 'id_number'
  | 'email'
  | 'phone'
  | 'country'
  | 'region'
  | 'city'
  | 'birth_date'
  | 'relationship'

/**
 * Versioned e-mail templates (CLAUDE.md §5, outbox). One catalog for the app and
 * the API (`packages/domain/src/notification/emailCatalog.ts`, OOC-87): every
 * transactional message the platform sends or plans to send has an entry there,
 * and the template it renders lives in the repository — never drawn only in the
 * provider's panel, so what the e-mail screen previews is what ships.
 */
export type EmailTemplate = EmailCatalogKey

/**
 * What an audit entry points at. Either real data (a course name, an operation
 * number) or field codes the UI translates — never a value from the log: the
 * log names which fields changed, not what they held (Ley 29733).
 */
export type AuditReference =
  | { kind: 'course'; name: string }
  | { kind: 'operation'; number: string }
  | { kind: 'fields'; fields: StudentField[] }

export interface AuditEntry {
  id: string
  at: string
  action: AuditAction
  /** Null when the account behind the entry no longer exists. */
  actorName: string | null
  actorRole: StaffRole | null
  reference: AuditReference | null
}

/** One page of a student's activity, newest first. */
export interface StudentActivityPage {
  items: AuditEntry[]
  /** Pass back as `?cursor=` for the next page; null on the last one. */
  nextCursor: string | null
}

/**
 * One payment on a student's file (OOC-62), as `GET /students/:id/payments`
 * answers it: enrollment, monthly module, paid procedure or lot, in any
 * state. Metadata only — the image is a separate, audited read.
 */
export interface StudentPaymentItem {
  id: string
  /** null = the enrollment; a kind = that paid procedure. */
  procedureKind: PaymentProcedureKind | null
  /** This student's courses the payment pays for. */
  courseNames: string[]
  /** Enrollments the payment pays for in all — above 1 is a lot (OOC-158). */
  enrollmentCount: number
  status: PaymentStatus
  method: PaymentMethod
  methodDetail: string | null
  operationNumber: string | null
  /** What the student declared they paid. */
  amountCents: number
  /** The frozen price it is checked against (the whole lot's, for a lot). */
  expectedAmountCents: number
  /** What OCR read off the receipt; null when nothing was read. */
  readAmountCents: number | null
  verdict: ReceiptVerdict | null
  rejectionReason: RejectionReason | null
  /** Whether a processed image exists to be opened. */
  hasReceipt: boolean
  currency: 'PEN'
  submittedAt: string
  decidedAt: string | null
}

/** Where a student's portal account stands, as the API derives it. */
export type PortalAccessState = 'none' | 'pending_activation' | 'active'

/** Full student file. */
export interface StudentDetail extends StudentRow {
  portalAccess: PortalAccessState
  guardian: GuardianSummary | null
  enrollments: EnrollmentHistoryItem[]
}

/* -------------------------------------------------------------------------- */
/* Class groups — where certificates are issued in batch                       */
/* -------------------------------------------------------------------------- */

/**
 * `draft` = opened in the panel but not on sale yet — dates may be missing and
 * the checkout never offers it (OOC-35). `finished` = classes are over but
 * certificates are still owed. `closed` = everyone who qualified already got
 * theirs. A failed student never gets one, so "all certificates issued" can
 * never be the gate — it would leave any class group with a failure open
 * forever.
 */
export type ClassGroupStatus =
  | 'draft'
  | 'enrolling'
  | 'in_progress'
  | 'finished'
  | 'closed'

/**
 * How the certificate is earned (`docs/REGRAS-NEGOCIO.md` §6). Most courses
 * certify on grades alone; Inglés Básico additionally requires a certification
 * exam the student has to request, so it never goes out in a blind batch.
 */
export type CertificateRule = 'automatic' | 'exam_required'

/** Final grade outcome. `auto_failed` is the DA — a missed final exam. */
export type GradeStatus = 'approved' | 'failed' | 'auto_failed' | 'pending'

export type CertificationExamStatus =
  | 'approved'
  | 'failed'
  | 'pending'
  | 'not_requested'

/** Weekday code — the screen resolves it to a short label via the locale. */
export type Weekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

/**
 * The language a course belongs to. Carried as catalogue data, not as a
 * translated enum: the Asociación runs ~10 languages and opens new ones
 * (quechua workshops included), and `CLAUDE.md` §1 is explicit that nothing
 * language-specific belongs in the code. Same treatment as `courseName`.
 */
export interface CourseLanguage {
  id: string
  name: string
}

/** A language on the list (OOC-128), with what hangs on it. */
export interface LanguageItem extends CourseLanguage {
  /** Live courses filed under it — while any, it cannot be retired. */
  courseCount: number
  /** Live teachers cleared for it. */
  teacherCount: number
}

/** One weekly meeting of a class group, `HH:mm` in America/Lima. */
export interface WeeklySlotItem {
  weekday: Weekday
  startTime: string
  endTime: string
}

/** A class group as the catalog API answers it (OOC-35). */
/**
 * One module run of a class group — the "sub-turma" (OOC-156): its own
 * teacher, schedule and Classroom. The runs of a class group go on at the same
 * time, and a new student starts in the first one.
 */
export interface ClassGroupModuleItem {
  id: string
  /** Which of the course's modules it teaches, 1-based; null = not set, or a full course. */
  module: number | null
  fullCourse: boolean
  teacherId: string | null
  teacherName: string
  legacyTeacherName: string
  slots: WeeklySlotItem[]
  classroomUrl: string | null
  classroomLinksByModule: Record<string, string>
  classroomLinks: ClassroomLink[]
  classroomMissing: boolean
  /** Its Google Meet (OOC-159); null = nobody pasted one yet. */
  meetUrl: string | null
  /** The module's end date in this run (OOC-180), `YYYY-MM-DD`; null = not set. */
  moduleEndsOn: string | null
  /** Confirmed seats in the run now. */
  students: number
}

export interface ClassGroupItem {
  id: string
  code: string
  courseId: string
  courseName: string
  /** Catalog text ("Inglés"), not a code — the screen folds by it. */
  language: string
  courseActive: boolean
  academicPeriodId: string
  academicPeriodName: string
  /**
   * Every live module run, in module order (OOC-156). The teaching fields
   * below (teacher to slots) repeat the first one — where a new student
   * starts — so a screen about a class group of one run reads them as it
   * always did; anything about several runs, or a teacher's runs, reads this.
   */
  modules: ClassGroupModuleItem[]
  /** The first run's teacher (OOC-80); null = nobody yet. */
  teacherId: string | null
  /** The allocated teacher's name, from their file; empty when unallocated. */
  teacherName: string
  /**
   * The free text typed before teachers had a file. Only a hint for whoever
   * links the class group to a real teacher — never shown as the teacher.
   */
  legacyTeacherName: string
  /**
   * The one Classroom pasted before OOC-144. Read-only: the API only shows it
   * while no module is set, and the form carries it onto the module picked.
   */
  classroomUrl: string | null
  /** Every module's stored Classroom (OOC-144), module number → link — what the form edits. */
  classroomLinksByModule: Record<string, string>
  /** The links of the modules it teaches, in order — the same quick links teacher and student open. */
  classroomLinks: ClassroomLink[]
  /** Some run of the class group is missing a Classroom — the "Sin Classroom" warning. */
  classroomMissing: boolean
  /** The first run's Meet (OOC-159) — what the form of a one-run class group edits. */
  meetUrl: string | null
  /** The first run's module end date (OOC-180), `YYYY-MM-DD` — what the form of a one-run class group edits. */
  moduleEndsOn: string | null
  /** Some run of the class group has no teacher yet. */
  teacherMissing: boolean
  /**
   * Which of the course's modules its first run teaches, 1-based (OOC-100) — what picks
   * the material its teacher opens. Null = not set yet.
   */
  module: number | null
  /** Teaches every module of the course (OOC-130); `module` is null then. */
  fullCourse: boolean
  slots: WeeklySlotItem[]
  /** Null only on a draft. */
  startsOn: string | null
  endsOn: string | null
  /** Null = no limit on that side of the enrollment window. */
  enrollmentOpensAt: string | null
  enrollmentClosesAt: string | null
  capacity: number
  seatsTaken: number
  /** Seats held above capacity (OOC-155) — the "+2" of "30/30 +2". */
  seatsOver: number
  /**
   * The seats it holds reached `class_group_almost_full_percent` of its
   * capacity, while selling or running (OOC-216) — the "Casi llena" badge.
   */
  almostFull: boolean
  status: ClassGroupStatus
  /** False once retired from the catalog — the row stays, off sale. */
  active: boolean
  waitlistCount: number
  /** Why it cannot be deleted, only retired; null = nothing ever touched it (23/11/2026). */
  deleteBlocker: ClassGroupDeleteBlocker | null
  /**
   * The course's plans it sells (OOC-219), as picked. Empty = every live plan
   * of the course — the class groups opened before the choice existed.
   */
  planIds: string[]
}

/**
 * What keeps a class group from being deleted — mirrors
 * `CLASS_GROUP_DELETE_BLOCKERS` in the domain: somebody enrolled, waited, is
 * checking out now, or a later period was copied from it.
 */
export type ClassGroupDeleteBlocker = 'enrollments' | 'waitlist' | 'checkout' | 'copies' | 'history'

/**
 * A teacher the class group form can allocate (OOC-80, `GET /catalog/teacher-options`):
 * the roster only, with what the form needs to filter by language and to warn
 * about the schedule — no document, contact or contract.
 */
export interface TeacherOption {
  id: string
  firstName: string
  lastName: string
  /** Catalog text, the same as `ClassGroupItem.language`. */
  languages: string[]
  availability: WeeklySlotItem[]
  /**
   * Their module runs (OOC-156) in class groups not yet finished, closed or
   * retired. `id` is the run's; `classGroupId` and `code` are its class group's.
   */
  classGroups: {
    id: string
    classGroupId: string
    code: string
    module: number | null
    academicPeriodId: string
    slots: WeeklySlotItem[]
  }[]
}

/** A sales period: its own class groups, start dates and seats (CLAUDE.md §1). */
export interface AcademicPeriodItem {
  id: string
  name: string
  startsOn: string
  endsOn: string
  active: boolean
  classGroupCount: number
}

/** One student waiting for a seat in a full class group. */
export interface WaitlistItem {
  id: string
  studentId: string
  studentName: string
  nationalIdType: NationalIdType
  nationalId: string
  joinedAt: string
}

/**
 * Who is enrolled in a class group (confirmed seats). `file` — national id and
 * contact — comes only to who reads the student file; the API leaves it out
 * for everyone else, and `view` says which of the two the reader got.
 */
/**
 * A monthly seat of a class group on its current module (OOC-86): `paid` —
 * bought and approved; `in_review` — the receipt waits in Payments; `due` —
 * nobody bought it, since `dueSince`; `unknown` — the module group has no
 * module number.
 */
export interface ClassGroupMonthlySeat {
  enrollmentId: string
  studentId: string
  studentName: string
  classGroupModuleId: string
  module: number | null
  attempt: number
  state: 'paid' | 'in_review' | 'due' | 'unknown'
  dueSince: string | null
  /** Later modules already bought ahead. */
  aheadModules: number[]
}

export interface ClassGroupRoster {
  view: 'full' | 'limited'
  items: ClassGroupRosterItem[]
}

export interface ClassGroupRosterItem {
  enrollmentId: string
  studentId: string
  studentName: string
  planName: string
  /** The enrollment's latest payment; null for a seat confirmed without one (seed, legacy import). */
  paymentStatus: PaymentStatus | null
  /** OOC-84: frozen seats of the class group are listed too, marked. Optional: an API from before it sends none. */
  academicStatus?: AcademicStatus
  file: {
    nationalIdType: NationalIdType
    nationalId: string
    email: string
    phone: string
  } | null
}

/**
 * A course as the catalog holds it. The class group is an instance of a course
 * with a schedule, a teacher and seats (`docs/REQUISITOS.md` RF09) — what lives
 * here is what every one of its class groups inherits.
 *
 * Price is deliberately absent: it is versioned and never edited, and the
 * enrollment freezes the `plan_price_id` in force (CLAUDE.md §5). Editing a
 * price from a course screen is how history gets revalidated.
 */
export interface CourseRow {
  id: string
  name: string
  language: CourseLanguage
  /** Catalog label ("A1", "Inicial", "B1") — data, not an enum. */
  level: string
  /**
   * What the course is, in the student's words. No longer asked when the
   * course is opened (OOC-107) — blank on new courses; the portal hides
   * "Sobre el curso" when it is.
   */
  summary: string
  /** Minimum age, per course (`docs/REGRAS-NEGOCIO.md` §2). */
  minAge: number
  modules: number
  /**
   * One Drive/Docs link per module, in order (OOC-94) — the material the
   * teacher opens on a class group of that module. Empty on a course that
   * predates it.
   */
  moduleMaterials: string[]
  /** Some module has no link — flagged "no material", still on sale. */
  missingModuleMaterials: boolean
  totalHours: number
  certificateRule: CertificateRule
  /** Administrative procedures the course offers (`docs/REGRAS-NEGOCIO.md` §5). */
  allowsFreeze: boolean
  /** "Cambio de aula" — moving to another schedule. */
  allowsTransfer: boolean
  /** "Traspaso de matrícula" — handing the enrollment to another person (OOC-105). */
  allowsEnrollmentTransfer: boolean
  /**
   * The assessment scheme the module's grade is computed from (OOC-181);
   * null = the teacher posts a single final grade.
   */
  assessmentSchemeId: string | null
  /** Intensive groups never get DA: each exam not sat counts 0 (OOC-181). */
  intensive: boolean
  /** A grade was posted by exam on the course: scheme and intensive flag are fixed. */
  assessmentLocked: boolean
  /**
   * The landing page whose enroll button opens the checkout on this course
   * (OOC-117). Null: no landing page links here.
   */
  landingKey: LandingCourseKey | null
  /** Out of the catalog does not delete anything — running class groups stay. */
  active: boolean
  /** Class groups already opened from this course. */
  classGroupCount: number
  /** Plans on it that are not retired. */
  planCount: number
  /**
   * A live plan has a price already in force. Without one the course never
   * reaches /enrollment, however many class groups are enrolling.
   */
  hasPriceInForce: boolean
  /** The live plans, oldest first, with the price in force now — what a class group may sell (OOC-219). */
  livePlans: CoursePlanOption[]
}

/** A live plan of a course as the class group form offers it (OOC-219). */
export interface CoursePlanOption {
  id: string
  name: string
  billing: 'package' | 'monthly'
  /** The price in force now; null = none yet. */
  amountCents: number | null
}

/**
 * The four things the catalog is made of, as the retire/restore routes name
 * them (`CatalogEntryKindSchema` in packages/domain).
 */
export type CatalogEntryKind = 'course' | 'plan' | 'class_group' | 'academic_period'

/** The subset of a course that coordination may change. */
export type CourseOptions = Pick<
  CourseRow,
  | 'minAge'
  | 'modules'
  | 'moduleMaterials'
  | 'totalHours'
  | 'certificateRule'
  | 'allowsFreeze'
  | 'allowsTransfer'
  | 'allowsEnrollmentTransfer'
  | 'assessmentSchemeId'
  | 'intensive'
  | 'active'
>

/**
 * Every `reason` a catalog write can answer, as the locale knows it
 * (`bo.catalog_errors.*`). Anything else falls back to `generic` — a code the
 * screen does not know never reaches the reader (CLAUDE.md §4).
 */
export type CatalogErrorKey =
  | 'generic'
  | 'course_not_found'
  | 'plan_not_found'
  | 'price_in_past'
  | 'period_not_found'
  | 'class_group_not_found'
  | 'invalid_date_range'
  | 'invalid_status_transition'
  | 'class_group_incomplete'
  | 'capacity_below_seats_taken'
  | 'class_group_course_locked'
  | 'class_group_plan_unavailable'
  | 'period_already_duplicated'
  | 'duplicate_same_period'
  | 'copy_name_unchanged'
  | 'assessment_scheme_not_found'
  | 'course_assessment_locked'
  | 'class_group_not_full'
  | 'waitlist_already_joined'
  | 'waitlist_already_enrolled'
  | 'waitlist_student_not_found'
  | 'waitlist_entry_closed'
  | 'waitlist_entry_not_found'
  | 'entry_not_found'
  | 'class_group_teacher_unavailable'
  | 'class_group_teacher_language'
  | 'landing_key_taken'
  | 'module_materials_incomplete'
  | 'module_material_invalid'
  | 'classroom_url_invalid'
  | 'meet_url_invalid'
  | 'class_group_module_out_of_range'
  | 'class_group_module_not_found'
  | 'class_group_module_taken'
  | 'class_group_module_alone'
  | 'class_group_module_last'
  | 'class_group_module_has_students'
  | 'class_group_module_ambiguous'
  | 'class_group_full_course_split'
  | 'language_not_found'
  | 'language_exists'
  | 'language_in_use'

export interface PlanPriceItem {
  id: string
  amountCents: number
  validFrom: string
  createdAt: string
}

/** How a plan is paid (OOC-86): a monthly plan's price is the price of one module. */
export type PlanBilling = 'package' | 'monthly'

export interface PlanDetail {
  id: string
  name: string
  billing: PlanBilling
  active: boolean
  currentPriceId: string | null
  prices: PlanPriceItem[]
}

export interface CourseDetail {
  course: CourseRow
  plans: PlanDetail[]
}

/**
 * A notice the teacher posts to the whole class group. It reaches every
 * enrolled student in their portal — the course page and the bell. Free text,
 * the teacher's own words; append-only like an observation: a notice that went
 * out to thirty students is corrected by posting another one.
 */
export interface ClassGroupNotice {
  id: string
  text: string
  /** ISO 8601 UTC, rendered in America/Lima. */
  postedAt: string
  authorName: string
}

/** Why a student is out of the batch — a code the locale turns into text. */
export type CertificateBlockReason =
  | 'grade_pending'
  | 'grade_below_minimum'
  | 'auto_failed'
  | 'payment_not_approved'
  | 'enrollment_not_completed'
  | 'exam_not_approved'
  | 'already_issued'

/* -------------------------------------------------------------------------- */
/* Teachers — who runs the class groups                                        */
/* -------------------------------------------------------------------------- */

/**
 * Out of the roster does not delete anything: a teacher who stopped teaching
 * still signed the grades of every class group they ran, and those class groups
 * keep pointing at them. Same treatment as `CourseRow.active`.
 */
export type TeacherStatus = 'active' | 'inactive'

/**
 * One window a teacher is free to take a class group in, on a weekday, in
 * America/Lima. `HH:mm`, end exclusive — the same shape as a weekly slot
 * of a class group, so a class group can be laid over the window it
 * was allocated into (`docs/REQUISITOS.md` RF03).
 */
export interface AvailabilitySlot {
  weekday: Weekday
  startTime: string
  endTime: string
}

/**
 * A teacher's contract: the window it covers, which is what the panel
 * watches — a teacher running a class group on an expired contract is the
 * institution's problem, not the teacher's.
 *
 * Recorded when the contract is generated from the published template
 * (OOC-124), with the version it was printed from so it prints again; the
 * signed copy is kept outside the platform. Contracts filed before that
 * (OOC-81) carry the uploaded PDF instead, behind a signed URL like a receipt
 * (CLAUDE.md §8).
 */
export interface TeacherContract {
  /** The record — what a download asks for. */
  id: string
  /** When it was generated or filed. */
  recordedAt: string
  /** The window it covers — ISO date, rendered in America/Lima. */
  startsAt: string
  endsAt: string
  /** The PDF filed before OOC-124; null for a generated contract. */
  file: { name: string; sizeBytes: number } | null
  /** The template version a generated contract prints from; null for a filed one. */
  templateVersion: number | null
}

/** One row of the teacher directory. */
export interface TeacherRow {
  id: string
  firstName: string
  lastName: string
  /**
   * The document, same shape as a student's. A teacher signs a contract, and a
   * contract is signed by somebody the institution can name on paper.
   */
  nationalIdType: NationalIdType | null
  nationalId: string | null
  /**
   * The panel invite's and the contract's address. Since OOC-196 the API keeps
   * it equal to `personalEmail`; a file saved before keeps its old one until
   * its next edit.
   */
  email: string
  /**
   * Any provider (OOC-161), required since OOC-196: the address the teacher
   * signs in to the portal with, the contract prints and the monthly feedback
   * goes to. Null only on a file saved before it was asked for.
   */
  personalEmail: string | null
  /** The shared Classroom login the teacher uses (OOC-196) — its e-mail only. */
  classroomAccount: { id: string; email: string } | null
  phone: string | null
  status: TeacherStatus
  /**
   * Languages the teacher is cleared to run a class group in — catalogue rows,
   * never a translated enum: the Asociación runs ~10 languages and opens new
   * ones, and nothing language-specific belongs in the code (CLAUDE.md §1).
   */
  languages: CourseLanguage[]
  /**
   * ISO 3166-1 alpha-2, resolved to a country name by the reader's locale.
   * Carried because origin is a selling point in the catalog — the Italian
   * class group is advertised with a "docente ítalo-peruano"
   * (`docs/REGRAS-NEGOCIO.md` §3, `docs/REQUISITOS.md` RF03) — not only
   * because it is personal data.
   */
  nationality: string | null
  /**
   * Where they live — not the same question as `nationality`, which is where
   * they are from. The contract needs an address; the catalog needs an origin.
   */
  country: string | null
  /** First-level division — `departamento` in Peru. Null outside it. */
  region: string | null
  city: string | null
  /** Street line: what is missing from country/region/city to post a letter. */
  addressLine: string | null
  /**
   * False while the file waits for the teacher's onboarding (OOC-103): document,
   * phone, nationality and address above are all null until they fill them.
   */
  profileComplete: boolean
  /** Null while nobody has filed one — which is itself worth flagging. */
  contract: TeacherContract | null
  /**
   * Whole days to `contract.endsAt`, negative once the date has passed, null
   * with no contract on file. Computed on the server clock and handed down like
   * the reservation countdown: computing it inside the component would hydrate
   * a different number than it rendered.
   */
  contractDaysLeft: number | null
  /** Class groups still enrolling or running. */
  activeClassGroups: number
  /** Seats taken across those class groups — the teaching load, in people. */
  studentCount: number
  /** `YYYY-MM-DD` — the day the file was registered. */
  joinedAt: string
}

/**
 * Full teacher file, as `GET /api/v1/teachers/:id` answers it (OOC-78). The
 * class groups are the ones allocated through `teacher_id`; the availability
 * is what the next allocation is drawn from — the two are read together, which
 * is why the file carries both.
 */
export interface TeacherDetail extends TeacherRow {
  availability: AvailabilitySlot[]
  classGroups: ClassGroupItem[]
  /**
   * Every contract ever recorded, newest first — the first is `contract`. Recording
   * again adds a row, never replaces one (OOC-81, OOC-124).
   */
  contracts: TeacherContract[]
  /** The backoffice's contract alert window (OOC-41), for the badge. */
  contractAlertDays: number
}

/* -------------------------------------------------------------------------- */
/* Payments — the ledger, the human decision and the validation parameters     */
/* -------------------------------------------------------------------------- */

/**
 * One line of the payment ledger, as `GET /api/v1/payments` serves it. Every
 * payment today belongs to an enrollment, so the course is what it was for.
 */
/** What a payment is for, when it is not the enrollment itself (OOC-83). */
export type PaymentProcedureKind = 'enrollment_certificate'

/**
 * One more enrollment a lot payment pays for (OOC-158): several courses — one
 * student's, or several children's — paid with one receipt. The payment's own
 * student and course are the lot's first item; these are the others.
 */
export interface PaymentLotItem {
  enrollmentId: string
  studentId: string
  studentName: string
  courseName: string
  classGroupName: string
  planName: string
  /** The plan price this enrollment was sold at — its share of the receipt. */
  expectedAmountCents: number
}

export interface PaymentRow {
  /** Null is the enrollment's own payment. */
  procedureKind: PaymentProcedureKind | null
  /** The modules a monthly purchase made later bought (OOC-86); null otherwise. */
  monthlyModules: number[] | null
  id: string
  enrollmentId: string
  studentId: string
  studentName: string
  courseName: string
  status: PaymentStatus
  method: PaymentMethod
  /** The free text that names an `other` method — that text is its label. */
  methodDetail: string | null
  operationNumber: string | null
  /** What the receipt says — equals the expected value once approved. */
  amountCents: number
  /** The frozen price it is checked against: the plan's or the procedure's. */
  expectedAmountCents: number
  /** The seat sits above its class group's capacity (OOC-155); false for a procedure. */
  overCapacity: boolean
  currency: 'PEN'
  submittedAt: string
  /** When the latest approval or rejection was recorded. Null while open. */
  decidedAt: string | null
  /** Who recorded that decision; null when the audit entry names no account. */
  decidedByName: string | null
  /** The other enrollments of a lot, in lot order — empty for one enrollment. */
  lot: PaymentLotItem[]
}

/** Where a payment's latest receipt upload stands, as the review queue reads it. */
export type ReviewReceiptState = 'missing' | 'uploading' | 'ready' | 'refused'

/** What the antifraud screening found on a receipt — only the kind of it. */
export type ReceiptFraudSignalKind =
  | 'identical_file'
  | 'similar_image'
  | 'edited_with_software'
  | 'modified_after_capture'
  | 'payer_name_mismatch'

/** One field the OCR read, with the model's own confidence (0–1). */
export interface ReadField<T> {
  value: T | null
  confidence: number
}

/** Why the OCR produced no reading — after its retries ran out. */
export type ReadingFailureReason = 'provider_unavailable' | 'invalid_response' | 'unexpected_error'

/**
 * What OCR level 1 read off the receipt (OOC-20). Shown to the reviewer next to
 * the receipt; the judgement on it is `ReviewVerdict` (OOC-21).
 */
export type ReceiptReading =
  | { state: 'not_read' }
  | { state: 'failed'; reason: ReadingFailureReason; modelName: string | null; readAt: string }
  | {
      state: 'read'
      /** Technical model id — for audit, never rendered (CLAUDE.md §4). */
      modelName: string | null
      modelVersion: string | null
      readAt: string
      amountCents: ReadField<number>
      operationNumber: ReadField<string>
      paymentMethod: ReadField<PaymentMethod> & { detail: string | null }
      payerName: ReadField<string>
      /** An instant in UTC, or a bare `YYYY-MM-DD` when the receipt printed no time. */
      paidAt: ReadField<string>
    }

/** The receipt traffic light's verdict (OOC-21). */
export type ReceiptVerdict = 'approve' | 'review' | 'reject_suggested'

export type ReceiptVerdictReason =
  | 'exact'
  | 'within_tolerance'
  | 'overpaid'
  | 'underpaid'
  | 'far_below'
  | 'amount_unread'
  | 'operation_number_unread'
  | 'operation_number_mismatch'
  | 'payment_method_unread'
  | 'payment_method_mismatch'

export interface ReviewVerdict {
  verdict: ReceiptVerdict
  reason: ReceiptVerdictReason
}

/** One payment still owed a decision, as `GET /api/v1/payments/review` serves it. */
export interface PaymentReviewItem {
  /** Null is the enrollment's own payment. */
  procedureKind: PaymentProcedureKind | null
  /** The modules a monthly purchase made later bought (OOC-86); null otherwise. */
  monthlyModules: number[] | null
  id: string
  enrollmentId: string
  studentId: string
  studentName: string
  /** The file's mobile number, for the WhatsApp shortcut (OOC-146) — `null`
   * for a role the API does not send it to. */
  studentPhone: string | null
  courseName: string
  classGroupName: string
  planName: string
  status: 'pending' | 'under_review'
  method: PaymentMethod
  methodDetail: string | null
  operationNumber: string | null
  expectedAmountCents: number
  /** The seat sits above its class group's capacity (OOC-155); false for a procedure. */
  overCapacity: boolean
  /** The other enrollments of a lot, in lot order — empty for one enrollment.
   * Deciding the payment decides all of them. */
  lot: PaymentLotItem[]
  currency: 'PEN'
  receipt: ReviewReceiptState
  fraudSignals: ReceiptFraudSignalKind[]
  /** What the OCR read off the latest receipt; `null` while there is no
   * processed receipt to read. */
  reading: ReceiptReading | null
  /** Whether `reading` and `verdict` are the first reading's or the latest
   * re-read's (Sessão 32). */
  readingSource: 'first' | 'reread'
  /** When a re-read still on its way was asked for; `null` when none is. */
  rereadRequestedAt: string | null
  /** Lowest confidence (0–1) among amount, operation number and method — 0
   * for a failed reading, `null` with no reading. What the queue sorts on. */
  confidence: number | null
  /** The traffic light's verdict on the latest receipt (or its latest
   * re-read); `null` while it has not run. */
  verdict: ReviewVerdict | null
  submittedAt: string
  /** When the open payment overstays the review window. */
  reviewDeadline: string
}

export interface PaymentReviewQueue {
  items: PaymentReviewItem[]
  /** Open payments matching the query, across every page. */
  total: number
  page: number
  pageSize: number
}

/** Why a human turned a receipt down — recorded with the rejection. */
export type RejectionReason =
  | 'amount_mismatch'
  | 'illegible'
  | 'duplicate'
  | 'not_a_receipt'
  | 'other'

/** The human decision over a receipt. Approving carries no reason: the tier
 *  ladder already said why it was here, and the audit entry records who. */
export type ReviewDecision =
  | { kind: 'approve' }
  | { kind: 'reject'; reason: RejectionReason; note: string }


/* -------------------------------------------------------------------------- */
/* Enrollments — who holds a seat, across every class group                    */
/* -------------------------------------------------------------------------- */

/**
 * One line of the enrollment ledger. Deliberately not the same shape as
 * `EnrollmentHistoryItem`: that one is read from inside a student's file, where
 * the person is already known, and this one is read across the institution,
 * where the person is the first thing the row has to say.
 */
/** Where an enrollment stands academically (OOC-84). */
export type AcademicStatus = 'active' | 'frozen' | 'completed'

export interface EnrollmentRow {
  id: string
  /**
   * The tracking code printed on the checkout's confirmation screen — what the
   * student quotes on the phone. Not `id`: an internal row id is not something
   * anybody should be reading out loud, and a code that only exists on the
   * student's side is a code nobody here can look up (`CLAUDE.md` §4).
   */
  code: string
  studentId: string
  studentName: string
  courseName: string
  /** Null when no class group roster claims this enrollment (mock gap only). */
  classGroupId: string | null
  classGroupName: string
  teacherName: string
  /** Null for a course no longer in the catalog — history keeps its own name. */
  language: CourseLanguage | null
  modality: ClassModality
  academicPeriodName: string
  /** The channel the enrollment came through (OOC-139). */
  origin: EnrollmentSource
  /** Which tab the row belongs to — shown as a column on the "all" tab. */
  classGroupStatus: ClassGroupStatus
  status: EnrollmentStatus
  seatStatus: SeatStatus
  /** OOC-84: active, frozen or completed — derived by the API. Optional: an API from before it sends none. */
  academicStatus?: AcademicStatus | null
  planName: string
  /** Frozen price version at enrollment time (CLAUDE.md §5). */
  planPriceId: string
  amountCents: number
  currency: 'PEN'
  paymentStatus: PaymentStatus
  paymentMethod: PaymentMethod
  /**
   * Free text naming the method when it is `other` — what the operator wrote,
   * and the only label that row has. Null on every rail.
   */
  paymentMethodDetail: string | null
  operationNumber: string | null
  createdAt: string
  paidAt: string | null
  progressPct: number | null
}

/**
 * Headline numbers of the section, scoped to the academic period: the ciclo is what the
 * institution closes against, and a daily count reads as zero on a Sunday.
 */
export interface EnrollmentMetrics {
  periodName: string
  total: number
  active: number
  /** `total` split by channel (OOC-139); the three add up to it. */
  byOrigin: Record<EnrollmentSource, number>
}

/* -------------------------------------------------------------------------- */
/* E-mail                                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The domain events the automatic e-mails hang off, and who each template is
 * written to — both closed vocabularies of the catalog in `@ooc/domain`.
 */
export type { EmailAudience, EmailStage }

/**
 * What the outbox knows about a template's messages over the window
 * (`GET /emails/flows`, OOC-88). Only what the platform itself writes: whether
 * the receiving server accepted a sent message, or bounced it, is the
 * provider's to report back, and until its webhook exists there is no such
 * figure — the screen says "unavailable", never zero. Opens are not counted
 * at all: that would mean a tracking pixel on every message, a consent
 * question (Ley 29733), not a metric to add on the way past.
 */
export interface EmailFlowCounts {
  sent: number
  /** The provider refused it or the retries ran out: nobody received it. */
  failed: number
  /** The staging allowlist refused the recipient — zero in production. */
  blocked: number
}

/**
 * One automatic e-mail, as the catalog lists it. Nothing here is a send button:
 * a transactional message is the consequence of something that happened in the
 * domain — a payment approved, a document issued — and the outbox carries it
 * (`docs/DOCUMENTOS-E-CERTIFICADOS.md` §4). Who it is written to, where it
 * fires and whether anything sends it come from the one catalog (OOC-87).
 */
export interface EmailFlow {
  template: EmailTemplate
  audience: EmailAudience
  /**
   * The event it leaves because of — the flow branches off this. Null for
   * account security and the staff's own e-mails: none is a step of the
   * student's journey.
   */
  stage: EmailStage | null
  /** Fires only when the case takes that turn: a branch, not a step everybody walks. */
  conditional: boolean
  /** Whether the platform writes it to the outbox today. False has no template to show yet. */
  emitted: boolean
  /**
   * Fingerprint of the template's words in the repository, all three locales —
   * the same words, the same value. Null when nothing sends it yet.
   */
  version: string | null
  /** Whether its words are edited from the panel (OOC-60). */
  editable: boolean
  /** The number of the wording published in the panel; null while the repository's goes out. */
  publishedVersion: number | null
  /** Over the catalog's window (`EmailFlowCatalog.windowDays`). */
  counts: EmailFlowCounts
}

export interface EmailFlowCatalog {
  windowDays: number
  flows: EmailFlow[]
}

/** The locales an e-mail is written in — the API's names, not the route codes. */
export type EmailLocale = 'es-PE' | 'pt-BR' | 'en'

/**
 * The repository template rendered by the worker's own `renderEmail`, over
 * invented sample data (`GET /emails/flows/:key/preview`) — never a real
 * student, never a copy written for the screen.
 */
export interface EmailPreview {
  locale: EmailLocale
  version: string
  /** The sample recipient — invented, like the names in the message. */
  to: string
  subject: string
  html: string
  text: string
  /** The panel version these words are (OOC-60); null = the repository's. */
  publishedVersion: number | null
}

/** Why one delivery did not land. */
/**
 * Why a send failed, as far as the outbox knows (`deliveryFailureReason`,
 * `packages/domain`). A full mailbox, an unknown address or a bounce only
 * exist once the provider's webhook reports them — until then this says which
 * side failed the send.
 */
export type EmailDeliveryReason =
  /** The provider never answered, or answered 5xx/429, and the retries ran out. */
  | 'provider_unavailable'
  /** The provider turned the message down (4xx). */
  | 'provider_refused'
  /** The platform could not write the e-mail. */
  | 'template_error'

/**
 * One e-mail that did not reach one person (OOC-90, `GET /emails/deliveries`).
 * It is a person, not a statistic: the student is on the other end waiting,
 * so the row carries who they are and opens their file — which is where the
 * phone number to call them on lives.
 */
export interface EmailDeliveryIssue {
  /** The failed outbox row. */
  id: string
  template: EmailTemplate
  /** Null when the row's subject no longer leads to a file. */
  studentId: string | null
  studentName: string | null
  /** The guardian gets a copy of a minor's enrollment e-mails. */
  recipientKind: 'student' | 'guardian'
  /** The address the failed send was written to. */
  address: string
  reason: EmailDeliveryReason
  /** Last attempt, ISO 8601 UTC. */
  at: string
  attempts: number
  /** False for an e-mail whose one-time link is gone (portal access). */
  resendable: boolean
}

export interface EmailDeliveryIssues {
  items: EmailDeliveryIssue[]
  /** Every failed row, past the 200 the list carries. */
  total: number
}

/* -------------------------------------------------------------------------- */
/* Settings — the numbers and names the platform runs on                       */
/* -------------------------------------------------------------------------- */


/**
 * The account a staff member manages for themselves — access, not identity.
 * Name, login e-mail and role are not here as editable values on purpose: the
 * role is written only by the dedicated promotion usecase (CLAUDE.md §8), and
 * the rest is administration's to change.
 */

/**
 * A shared Google Classroom login (OOC-196), as `GET /classroom-accounts`
 * answers it — never the password, which has a route of its own.
 */
export interface ClassroomAccountRow {
  id: string
  email: string
  /** The teachers using it now. */
  teachers: { id: string; firstName: string; lastName: string }[]
  passwordChangedAt: string
  releasedAt: string | null
  /** A teacher stopped using it after the last password change: they still know it. */
  passwordChangeDue: boolean
}

export interface ClassroomAccountList {
  items: ClassroomAccountRow[]
  /** `classroom_account_max_teachers` (Configuración). */
  maxTeachers: number
}
