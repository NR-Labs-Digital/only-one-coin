import { classGroupOfferKey } from '@ooc/domain/class-group-offer'
import type { ClassGroupItem, WeeklySlotItem } from './types'

/**
 * "Abrir otra aula en este horario" (OOC-217): the new class group wizard,
 * filled in from a class group that is selling well. A shortcut, not a rule —
 * every field stays editable, and what is saved goes through the same
 * `POST /class-groups` as any new class group.
 *
 * What makes the copies one choice in the checkout (OOC-140) is the offer key
 * (`@ooc/domain/class-group-offer`): same course, same dates, same week of
 * the entry run — and, on the server, the same period (`offerOf`). So the
 * prefill keeps those values *exactly* as the source holds them: the week is
 * the source's own slots (a class group whose days run at different hours
 * would otherwise be flattened to the first slot's hours by the form), and
 * the dates are the source's instants (a legacy row stored at some other
 * hour than Lima's midnight would not survive a round trip through a date
 * input). Only a field the person changes is replaced by what they typed.
 *
 * Teacher, Classroom and Meet are one class group's each, so they are not
 * copied; the code comes from the API's sequence.
 */
export interface ClassGroupPrefill {
  /** The source's code — what the wizard and its review name. */
  sourceCode: string
  courseId: string
  academicPeriodId: string
  /** The entry run's module (OOC-156): where a new student starts. */
  module: number | null
  fullCourse: boolean
  /** The entry run's week, as stored. */
  slots: WeeklySlotItem[]
  startsOn: string | null
  endsOn: string | null
  enrollmentOpensAt: string | null
  enrollmentClosesAt: string | null
  capacity: number
  /**
   * The plans the source sells (OOC-219), as stored — part of the checkout
   * key, so the copies sell the same plans and stay its siblings.
   */
  planIds: string[]
  /**
   * Whether the source is selling right now — enrolling, with its window
   * open. Only then can the copies be "sold together" with it: a draft or a
   * closed window sells nothing, whatever the key says.
   */
  sourceOnSale: boolean
}

/** The wizard's starting values for another class group at the source's hour. */
export function siblingPrefillOf(source: ClassGroupItem, now: Date = new Date()): ClassGroupPrefill {
  return {
    sourceCode: source.code,
    courseId: source.courseId,
    academicPeriodId: source.academicPeriodId,
    module: source.module,
    fullCourse: source.fullCourse,
    slots: source.slots.map((slot) => ({ ...slot })),
    startsOn: source.startsOn,
    endsOn: source.endsOn,
    enrollmentOpensAt: source.enrollmentOpensAt,
    enrollmentClosesAt: source.enrollmentClosesAt,
    capacity: source.capacity,
    planIds: [...source.planIds],
    sourceOnSale:
      source.status === 'enrolling' &&
      (source.enrollmentClosesAt === null || new Date(source.enrollmentClosesAt).getTime() > now.getTime()),
  }
}

/**
 * Who may open another class group at this hour: a class group on sale or
 * about to be. A running one is left out — its start date is past, and copies
 * of it would be born with dates nobody can sell.
 */
export function canOpenSibling(group: ClassGroupItem): boolean {
  return group.active && group.courseActive && (group.status === 'draft' || group.status === 'enrolling')
}

/** The schedule fields a create sends, as the form decided them. */
export interface CreateScheduleFields {
  academicPeriodId: string
  courseId: string
  slots: WeeklySlotItem[]
  startsOn: string | null
  endsOn: string | null
  /** The plans the copies will sell (OOC-219); empty = every plan. */
  planIds: string[]
}

/**
 * What the create sends for the week and the dates: the source's stored values
 * while the person has not touched them, what they typed once they have.
 */
export function scheduleToSend(
  prefill: ClassGroupPrefill | undefined,
  typed: { slots: WeeklySlotItem[]; startsOn: string | null; endsOn: string | null },
  touched: { schedule: boolean; startsOn: boolean; endsOn: boolean },
): { slots: WeeklySlotItem[]; startsOn: string | null; endsOn: string | null } {
  if (!prefill) return typed
  return {
    slots: touched.schedule ? typed.slots : prefill.slots,
    startsOn: touched.startsOn ? typed.startsOn : prefill.startsOn,
    endsOn: touched.endsOn ? typed.endsOn : prefill.endsOn,
  }
}

/**
 * What the review says about the copies and the source:
 * - `joins`: sold together with it — same checkout key and period, and the
 *   source is on sale now;
 * - `changed`: the person changed the course, period, dates, week or plans;
 * - `source_not_selling`: same hour, but the source is not selling now
 *   (draft, or its window closed), so the copies sell on their own;
 * - `source_undated`: the source has no start date — a draft — so there is no
 *   offer to join yet.
 * The end date may be missing (OOC-218): the key groups those together.
 */
export type SiblingVerdict = 'joins' | 'changed' | 'source_not_selling' | 'source_undated'

export function siblingVerdict(prefill: ClassGroupPrefill, sent: CreateScheduleFields): SiblingVerdict {
  if (!prefill.startsOn) return 'source_undated'
  const same =
    sent.startsOn !== null &&
    sent.academicPeriodId === prefill.academicPeriodId &&
    classGroupOfferKey({
        courseId: sent.courseId,
        startsOn: sent.startsOn,
        endsOn: sent.endsOn,
        slots: sent.slots,
        planIds: sent.planIds,
      }) ===
      classGroupOfferKey({
        courseId: prefill.courseId,
        startsOn: prefill.startsOn,
        endsOn: prefill.endsOn,
        slots: prefill.slots,
        planIds: prefill.planIds,
      })
  if (!same) return 'changed'
  return prefill.sourceOnSale ? 'joins' : 'source_not_selling'
}
