import { describe, expect, it } from 'vitest'
import { liveClasses } from './live-class'
import type { Enrollment } from './types'

function enrollment(overrides: Partial<Enrollment['classGroup']> = {}, extra: Partial<Enrollment> = {}): Enrollment {
  return {
    id: 'enr-1',
    status: 'active',
    classAccessLock: null,
    course: { name: 'Inglés Básico' },
    classGroup: {
      name: 'A-00042',
      teacherName: 'Ana',
      // Tuesday 19:00–20:30 Lima.
      schedule: [{ weekday: 2, startTime: '19:00', endTime: '20:30' }],
      startDate: '2026-10-06T05:00:00.000Z',
      endDate: '2026-12-15T05:00:00.000Z',
      classroomLinks: [{ module: 1, url: 'https://classroom.google.com/c/m1' }],
      meetUrl: 'https://meet.google.com/abc-defg-hij',
      ...overrides,
    },
    ...extra,
  } as Enrollment
}

// 2026-12-01 is a Tuesday. Lima is UTC−5.
const lima = (hhmm: string) => new Date(`2026-12-01T${hhmm}:00-05:00`)

describe('liveClasses', () => {
  it('lights the Meet inside the slot', () => {
    expect(liveClasses([enrollment()], lima('19:30'))).toEqual([
      expect.objectContaining({ url: 'https://meet.google.com/abc-defg-hij', isMeet: true, endsAt: '20:30' }),
    ])
  })

  it('opens ten minutes early and closes at the end', () => {
    expect(liveClasses([enrollment()], lima('18:50'))).toHaveLength(1)
    expect(liveClasses([enrollment()], lima('18:49'))).toHaveLength(0)
    expect(liveClasses([enrollment()], lima('20:30'))).toHaveLength(0)
  })

  it('is off on another weekday', () => {
    expect(liveClasses([enrollment()], new Date('2026-12-02T19:30:00-05:00'))).toHaveLength(0)
  })

  it('falls back to the single Classroom without a Meet', () => {
    expect(liveClasses([enrollment({ meetUrl: null })], lima('19:30'))).toEqual([
      expect.objectContaining({ url: 'https://classroom.google.com/c/m1', isMeet: false }),
    ])
  })

  it('stays off behind the padlock, outside the dates, or without a link', () => {
    expect(liveClasses([enrollment({}, { classAccessLock: 'monthly_payment_due' })], lima('19:30'))).toHaveLength(0)
    expect(liveClasses([enrollment({ endDate: '2026-11-24T05:00:00.000Z' })], lima('19:30'))).toHaveLength(0)
    expect(liveClasses([enrollment({ meetUrl: null, classroomLinks: [] })], lima('19:30'))).toHaveLength(0)
  })
})
