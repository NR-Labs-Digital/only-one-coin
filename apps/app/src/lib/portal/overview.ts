import type {
  GuardianConsentView,
  Enrollment,
  NextClassOccurrence,
  Payment,
  PaymentMethod,
  ProcedureCatalogItem,
  StudentRequest,
  PaymentStatus,
  PortalProfile,
  SeatStatus,
  Student,
  WeeklySlot,
} from './types'
import { safeClassroomLinks, safeMeetUrl, type ClassroomLink } from '@/lib/backoffice/class-links'

/**
 * `GET /portal/overview` as the API sends it (apps/api,
 * `GetPortalOverviewRoute`) and the mapping to the shapes the portal screens
 * render. Pure — no fetch here — so the mapping reads on its own.
 */

type ApiWeekday = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun'

interface ApiPayment {
  id: string
  amountCents: number
  currency: 'PEN'
  method: PaymentMethod
  methodDetail: string | null
  status: PaymentStatus
  operationNumber: string | null
  submittedAt: string
  settledAt: string | null
  hasReceipt: boolean
}

interface ApiModuleAttempt {
  module: number
  attempt: number
}

interface ApiMonthly {
  current: ApiModuleAttempt | null
  lock: 'monthly_payment_due' | 'monthly_payment_in_review' | null
  modulePriceCents: number | null
  currency: 'PEN'
  forSale: ApiModuleAttempt[]
  bought: (ApiModuleAttempt & { status: 'pending' | 'under_review' | 'approved' })[]
}

interface ApiEnrollment {
  id: string
  code: string
  status: 'under_review' | 'active' | 'completed' | 'rejected'
  seatStatus: SeatStatus
  createdAt: string
  course: {
    name: string
    summary: string
    level: string
    minAge: number
    requiresCertificationExam: boolean
  }
  classGroup: {
    name: string
    teacherName: string
    slots: { weekday: ApiWeekday; startTime: string; endTime: string }[]
    startsOn: string | null
    endsOn: string | null
    classroomLinks: ClassroomLink[]
    /** OOC-159; null unless the seat is confirmed. Optional: an API from before it sends none. */
    meetUrl?: string | null
  }
  academicPeriodName: string
  plan: { name: string; priceId: string; priceCents: number; currency: 'PEN' }
  payments: ApiPayment[]
  /** OOC-86; null for a package plan. Optional: an API from before it sends none. */
  monthly?: ApiMonthly | null
  /** The final grade the teacher posted (OOC-38); `grade` null on a DA. */
  finalGrade: { grade: number | null; didNotSit: boolean; recordedAt: string; official: boolean } | null
}

interface ApiProcedureRequest {
  id: string
  kind: StudentRequest['type']
  status: StudentRequest['status']
  courseName: string
  createdAt: string
  priceCents: number
  currency: 'PEN'
  payment: ApiPayment
}

export interface OverviewResponse {
  /** Optional until every API in the air answers it (OOC-147). */
  profileId?: string
  profiles?: PortalProfile[]
  student: Student
  enrollments: ApiEnrollment[]
  /** `platform_settings.passing_grade` (OOC-41); null when the API could not read it. */
  passingGrade: number | null
  /** Optional until every API in the air answers it (OOC-72). */
  guardianConsent?: GuardianConsentView
  procedures: { kind: ProcedureCatalogItem['type']; priceCents: number; currency: 'PEN'; eligible: ProcedureCatalogItem['eligible'] }[]
  requests: ApiProcedureRequest[]
  /** Optional until every API in the air answers it (OOC-165). */
  surveysDue?: { enrollmentId: string; courseName: string; closesAt: string }[]
}

export function toProcedure(row: OverviewResponse['procedures'][number]): ProcedureCatalogItem {
  return { type: row.kind, priceCents: row.priceCents, currency: row.currency, eligible: row.eligible }
}

/** `resultUrl` stays null until the constancia exists as a document (OOC-33). */
export function toRequest(row: ApiProcedureRequest): StudentRequest {
  return {
    id: row.id,
    type: row.kind,
    status: row.status,
    courseName: row.courseName,
    priceCents: row.priceCents,
    currency: row.currency,
    createdAt: row.createdAt,
    payment: toPayment(row.payment),
    resultUrl: null,
  }
}

/** The API's weekday code → the portal's `weekday_short.<n>` index (0 = Sunday). */
const WEEKDAY_INDEX: Record<ApiWeekday, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
}

/**
 * What the student is told about a payment. `pending` and `under_review` are
 * one state from their side — the receipt went in and a person has not
 * decided yet — so both read as `under_review`. "Pending" beside money they
 * already sent reads as "pay again"; and the split itself is the traffic
 * light's verdict (apps/api, Semáforo), which is the reviewer's, not theirs.
 */
function toPayment(p: ApiPayment): Payment {
  return { ...p, status: p.status === 'pending' ? 'under_review' : p.status }
}

export function toEnrollment(row: ApiEnrollment): Enrollment {
  const payments = row.payments.map(toPayment)
  return {
    id: row.id,
    code: row.code,
    status: row.status,
    seatStatus: row.seatStatus,
    createdAt: row.createdAt,
    course: { ...row.course, materials: [] },
    classGroup: {
      name: row.classGroup.name,
      teacherName: row.classGroup.teacherName,
      schedule: row.classGroup.slots.map(
        (slot): WeeklySlot => ({
          weekday: WEEKDAY_INDEX[slot.weekday],
          startTime: slot.startTime,
          endTime: slot.endTime,
        }),
      ),
      startDate: row.classGroup.startsOn,
      endDate: row.classGroup.endsOn,
      // Re-checked before they become an href: only a Classroom link opens.
      classroomLinks: safeClassroomLinks(row.classGroup.classroomLinks),
      meetUrl: safeMeetUrl(row.classGroup.meetUrl),
    },
    plan: { name: row.plan.name, priceCents: row.plan.priceCents, currency: row.plan.currency },
    academicPeriod: { name: row.academicPeriodName },
    // Modules and progress have no backend yet (OOC-94/85): nothing to draw a
    // bar from. The monthly rail and its lock are real since OOC-86, the final
    // grade since OOC-38.
    billingMode: row.monthly ? 'monthly' : 'package',
    monthly: row.monthly
      ? {
          current: row.monthly.current,
          modulePriceCents: row.monthly.modulePriceCents,
          currency: row.monthly.currency,
          forSale: row.monthly.forSale,
          // A receipt waiting for a person is one state from the student's side.
          bought: row.monthly.bought.map((item) => ({
            module: item.module,
            attempt: item.attempt,
            status: item.status === 'approved' ? 'approved' : 'under_review',
          })),
        }
      : null,
    modules: [],
    payments,
    classAccessLock: row.monthly?.lock ?? null,
    finalGrade: row.finalGrade
      ? row.finalGrade.didNotSit || row.finalGrade.grade === null
        ? 'did_not_attempt'
        : row.finalGrade.grade
      : null,
    finalGradeOfficial: row.finalGrade?.official ?? false,
    progressPct: null,
  }
}

/**
 * Peru keeps UTC−5 all year (no daylight saving since 1994), so a class time
 * in America/Lima is a fixed offset from UTC.
 */
const LIMA_OFFSET_MS = -5 * 60 * 60 * 1000
export const DAY_MS = 24 * 60 * 60 * 1000

/** The calendar day an instant falls on in Lima, as UTC midnight of that day. */
export function limaDay(instant: Date): number {
  const shifted = instant.getTime() + LIMA_OFFSET_MS
  return shifted - (((shifted % DAY_MS) + DAY_MS) % DAY_MS)
}

/** `"HH:mm"` in Lima on a Lima day → the UTC instant. */
export function limaInstant(day: number, hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return day + ((h ?? 0) * 60 + (m ?? 0)) * 60 * 1000 - LIMA_OFFSET_MS
}

/**
 * The next class of an active enrollment, from the class group's weekly slots
 * and its dates — the calendar the coordination set, not a guess. A class
 * that is running right now still counts (its end is in the future), so the
 * student who opens the portal five minutes late still finds it. Enrollments
 * under review never get one: the seat is not theirs yet.
 */
export function nextClassOf(enrollments: Enrollment[], now: Date): NextClassOccurrence | null {
  let best: { at: number; enrollment: Enrollment } | null = null

  for (const enrollment of enrollments) {
    const { startDate, endDate, schedule } = enrollment.classGroup
    if (enrollment.status !== 'active' || !startDate || schedule.length === 0) continue

    const firstDay = limaDay(new Date(startDate))
    // No end date (OOC-218): the class group runs on, so the week ahead is open.
    const lastDay = endDate ? limaDay(new Date(endDate)) : Number.POSITIVE_INFINITY
    const fromDay = Math.max(firstDay, limaDay(now))

    // One week ahead is enough: every slot recurs within seven days.
    for (let day = fromDay; day <= lastDay && day < fromDay + 7 * DAY_MS; day += DAY_MS) {
      const weekday = new Date(day).getUTCDay()
      for (const slot of schedule) {
        if (slot.weekday !== weekday) continue
        if (limaInstant(day, slot.endTime) <= now.getTime()) continue
        const at = limaInstant(day, slot.startTime)
        if (!best || at < best.at) best = { at, enrollment }
      }
    }
  }

  if (!best) return null
  const { enrollment } = best
  return {
    enrollmentId: enrollment.id,
    courseName: enrollment.course.name,
    classGroupName: enrollment.classGroup.name,
    teacherName: enrollment.classGroup.teacherName,
    startsAt: new Date(best.at).toISOString(),
    classroomLinks: enrollment.classGroup.classroomLinks,
    classAccessLock: enrollment.classAccessLock,
  }
}

/** The payment that speaks for the enrollment now — the newest. */
export function currentPayment(enrollment: Enrollment): Payment | null {
  return enrollment.payments[0] ?? null
}
