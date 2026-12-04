import { describe, expect, it } from 'vitest'
import { classGroupOfferKey } from '@ooc/domain/class-group-offer'
import type { ClassGroupItem } from './types'
import { limaDateToIso } from './lima-date'
import { canOpenSibling, scheduleToSend, siblingPrefillOf, siblingVerdict } from './class-group-prefill'

function source(overrides: Partial<ClassGroupItem> = {}): ClassGroupItem {
  return {
    id: 'cg-1',
    code: 'A-00042',
    courseId: 'course-1',
    courseName: 'Inglés Básico',
    language: 'Inglés',
    courseActive: true,
    academicPeriodId: 'period-1',
    academicPeriodName: '2027-I',
    modules: [],
    teacherId: 'teacher-1',
    teacherName: 'Ana Pérez',
    legacyTeacherName: '',
    classroomUrl: null,
    classroomLinksByModule: { '1': 'https://classroom.google.com/c/abc' },
    classroomLinks: [],
    classroomMissing: false,
    meetUrl: 'https://meet.google.com/abc-defg-hij',
    moduleEndsOn: null,
    teacherMissing: false,
    module: 1,
    fullCourse: false,
    // Days at different hours: the form shows one start and end for all days.
    slots: [
      { weekday: 'mon', startTime: '09:00', endTime: '10:30' },
      { weekday: 'wed', startTime: '09:00', endTime: '10:30' },
      { weekday: 'sat', startTime: '10:00', endTime: '11:30' },
    ],
    startsOn: '2027-01-04T05:00:00.000Z',
    endsOn: '2027-02-26T05:00:00.000Z',
    enrollmentOpensAt: '2026-12-01T14:00:00.000Z',
    enrollmentClosesAt: null,
    capacity: 30,
    seatsTaken: 28,
    seatsOver: 1,
    status: 'enrolling',
    active: true,
    waitlistCount: 0,
    deleteBlocker: 'enrollments',
    almostFull: false,
    planIds: [],
    ...overrides,
  }
}

describe('siblingPrefillOf (OOC-217)', () => {
  it('copies what the offer and the sale need, never the teacher, the links or the seats taken', () => {
    const prefill = siblingPrefillOf(source())

    expect(prefill).toEqual({
      sourceCode: 'A-00042',
      courseId: 'course-1',
      academicPeriodId: 'period-1',
      module: 1,
      fullCourse: false,
      slots: source().slots,
      startsOn: '2027-01-04T05:00:00.000Z',
      endsOn: '2027-02-26T05:00:00.000Z',
      enrollmentOpensAt: '2026-12-01T14:00:00.000Z',
      enrollmentClosesAt: null,
      capacity: 30,
      planIds: [],
      sourceOnSale: true,
    })
    expect(prefill).not.toHaveProperty('teacherId')
    expect(prefill).not.toHaveProperty('meetUrl')
  })

  it('does not share the slot objects with the source', () => {
    const group = source()
    const prefill = siblingPrefillOf(group)
    prefill.slots[0]!.startTime = '07:00'
    expect(group.slots[0]!.startTime).toBe('09:00')
  })
})

describe('scheduleToSend (OOC-217)', () => {
  const flattened = [
    { weekday: 'mon' as const, startTime: '09:00', endTime: '10:30' },
    { weekday: 'wed' as const, startTime: '09:00', endTime: '10:30' },
    { weekday: 'sat' as const, startTime: '09:00', endTime: '10:30' },
  ]
  const typed = { slots: flattened, startsOn: limaDateToIso('2027-01-04'), endsOn: limaDateToIso('2027-02-26') }

  it('sends the source week and dates as stored while nothing was touched', () => {
    const prefill = siblingPrefillOf(source({ startsOn: '2027-01-04T15:00:00.000Z' }))
    const sent = scheduleToSend(prefill, typed, { schedule: false, startsOn: false, endsOn: false })

    expect(sent.slots).toEqual(prefill.slots)
    expect(sent.startsOn).toBe('2027-01-04T15:00:00.000Z')
    expect(sent.endsOn).toBe(prefill.endsOn)
  })

  it('sends what was typed once a field is touched', () => {
    const prefill = siblingPrefillOf(source())
    const sent = scheduleToSend(prefill, typed, { schedule: true, startsOn: false, endsOn: true })

    expect(sent.slots).toEqual(flattened)
    expect(sent.startsOn).toBe(prefill.startsOn)
    expect(sent.endsOn).toBe(typed.endsOn)
  })

  it('is what was typed on a plain new class group', () => {
    expect(scheduleToSend(undefined, typed, { schedule: false, startsOn: false, endsOn: false })).toEqual(typed)
  })
})

describe('siblingVerdict (OOC-217)', () => {
  const prefill = siblingPrefillOf(source())
  const untouched = {
    academicPeriodId: 'period-1',
    courseId: 'course-1',
    slots: prefill.slots,
    startsOn: prefill.startsOn,
    endsOn: prefill.endsOn,
    planIds: prefill.planIds,
  }

  it('joins for the prefill as it opens from a source on sale — the checkout key of the source', () => {
    expect(siblingVerdict(prefill, untouched)).toBe('joins')
    expect(
      classGroupOfferKey({ courseId: untouched.courseId, startsOn: untouched.startsOn!, endsOn: untouched.endsOn, slots: untouched.slots }),
    ).toBe(
      classGroupOfferKey({ courseId: 'course-1', startsOn: source().startsOn!, endsOn: source().endsOn, slots: source().slots }),
    )
  })

  it('ignores the order of the days', () => {
    expect(siblingVerdict(prefill, { ...untouched, slots: [...prefill.slots].reverse() })).toBe('joins')
  })

  it('joins a source without an end date (OOC-218)', () => {
    const open = siblingPrefillOf(source({ endsOn: null }))
    expect(siblingVerdict(open, { ...untouched, endsOn: null })).toBe('joins')
    expect(siblingVerdict(open, untouched)).toBe('changed')
  })

  it('copies the plans and is changed when they differ (OOC-219)', () => {
    const forty = siblingPrefillOf(source({ planIds: ['p40'] }))
    expect(forty.planIds).toEqual(['p40'])
    const sent = { ...untouched, planIds: ['p40'] }
    expect(siblingVerdict(forty, sent)).toBe('joins')
    expect(siblingVerdict(forty, { ...sent, planIds: [] })).toBe('changed')
  })

  it('is changed when the course, period, dates or week change', () => {
    expect(siblingVerdict(prefill, { ...untouched, courseId: 'course-2' })).toBe('changed')
    expect(siblingVerdict(prefill, { ...untouched, academicPeriodId: 'period-2' })).toBe('changed')
    expect(siblingVerdict(prefill, { ...untouched, endsOn: '2027-03-05T05:00:00.000Z' })).toBe('changed')
    expect(siblingVerdict(prefill, { ...untouched, startsOn: null })).toBe('changed')
    expect(
      siblingVerdict(prefill, {
        ...untouched,
        slots: prefill.slots.map((slot) => ({ ...slot, startTime: '09:15' })),
      }),
    ).toBe('changed')
  })

  it('says the source is not selling when it is a draft or its window closed', () => {
    const now = new Date('2026-12-20T00:00:00.000Z')
    expect(siblingVerdict(siblingPrefillOf(source({ status: 'draft' }), now), untouched)).toBe('source_not_selling')
    expect(
      siblingVerdict(siblingPrefillOf(source({ enrollmentClosesAt: '2026-12-10T00:00:00.000Z' }), now), untouched),
    ).toBe('source_not_selling')
    expect(
      siblingVerdict(siblingPrefillOf(source({ enrollmentClosesAt: '2026-12-30T00:00:00.000Z' }), now), untouched),
    ).toBe('joins')
  })

  it('says the source has no dates instead of blaming an edit', () => {
    const undated = siblingPrefillOf(source({ status: 'draft', startsOn: null, endsOn: null }))
    expect(siblingVerdict(undated, { ...untouched, startsOn: null, endsOn: null })).toBe('source_undated')
  })
})

describe('canOpenSibling (OOC-217)', () => {
  it('offers it on a class group selling or about to', () => {
    expect(canOpenSibling(source({ status: 'draft' }))).toBe(true)
    expect(canOpenSibling(source({ status: 'enrolling' }))).toBe(true)
  })

  it('not once it is running or over, off the catalog, or its course is', () => {
    expect(canOpenSibling(source({ status: 'in_progress' }))).toBe(false)
    expect(canOpenSibling(source({ status: 'finished' }))).toBe(false)
    expect(canOpenSibling(source({ status: 'closed' }))).toBe(false)
    expect(canOpenSibling(source({ active: false }))).toBe(false)
    expect(canOpenSibling(source({ courseActive: false }))).toBe(false)
  })
})
