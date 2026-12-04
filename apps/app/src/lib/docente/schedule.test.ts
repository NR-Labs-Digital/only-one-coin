import { describe, expect, it } from 'vitest'
import type { AgendaClassGroup } from '@/lib/agenda'
import { classWhen, eventWhen, nextClass, weekClasses } from './schedule'
import { eventsOn } from '@/lib/agenda'

/** 2026-11-30 is a Monday. */
const TODAY = '2026-11-30'
const at = (hours: number, minutes = 0) => hours * 60 + minutes

function group(overrides: Partial<AgendaClassGroup> = {}): AgendaClassGroup {
  return {
    id: 'run-ingles',
    pageId: 'run-ingles',
    module: 1,
    courseName: 'Inglés Básico',
    code: 'A-00142',
    academicPeriodName: 'Ciclo 2026-IV',
    status: 'in_progress',
    teacherId: null,
    teacherName: '',
    slots: [
      { weekday: 'mon', startTime: '19:00', endTime: '21:00' },
      { weekday: 'wed', startTime: '19:00', endTime: '21:00' },
    ],
    classroomLinks: [],
    meetUrl: null,
    students: 28,
    materialUrl: null,
    startDate: '2026-11-01',
    endDate: '2026-12-21',
    ...overrides,
  }
}

const saturday = group({
  id: 'run-aleman',
  pageId: 'run-aleman',
  courseName: 'Alemán',
  code: 'SEED-04',
  slots: [{ weekday: 'sat', startTime: '09:00', endTime: '12:00' }],
})

const groups = [group(), saturday]

describe('nextClass', () => {
  it('now inside a slot', () => {
    expect(nextClass(groups, TODAY, at(19, 30))).toMatchObject({
      state: 'now',
      event: { day: TODAY, startTime: '19:00' },
    })
  })

  it('end minute is not now', () => {
    expect(nextClass(groups, TODAY, at(21))).toMatchObject({
      state: 'next',
      event: { day: '2026-12-02', startTime: '19:00' },
    })
  })

  it('next later today', () => {
    expect(nextClass(groups, TODAY, at(14))).toMatchObject({
      state: 'next',
      event: { day: TODAY, startTime: '19:00' },
    })
  })

  it('nextClass returns null without dated running groups', () => {
    expect(nextClass([group({ status: 'finished' })], TODAY, at(10))).toBeNull()
    expect(nextClass([], TODAY, at(10))).toBeNull()
  })

  it('ignores a group after its last date', () => {
    expect(nextClass(groups, '2026-12-22', 0)).toBeNull()
  })

  it('picks the earliest of two runs at the same time', () => {
    const early = group({ id: 'run-b', slots: [{ weekday: 'mon', startTime: '18:00', endTime: '19:00' }] })
    expect(nextClass([group(), early], TODAY, at(10))?.event.group.id).toBe('run-b')
  })
})

describe('weekClasses', () => {
  it('week has seven days, empty ones included', () => {
    expect(weekClasses(groups, TODAY).map((entry) => entry.day)).toEqual([
      '2026-11-30',
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
    ])
  })

  it('same-time runs both listed', () => {
    const twin = group({ id: 'run-twin' })
    const [monday] = weekClasses([group(), twin], TODAY)
    expect(monday.events.map((event) => event.group.id)).toEqual(['run-ingles', 'run-twin'])
  })

  it('leaves finished groups out', () => {
    const week = weekClasses([group({ status: 'finished' })], TODAY)
    expect(week.every((entry) => entry.events.length === 0)).toBe(true)
  })
})

describe('classWhen', () => {
  const monday = (minutes: number) => nextClass(groups, TODAY, minutes)!

  it('says now while the class runs', () => {
    expect(classWhen(monday(at(19, 30)), TODAY, at(19, 30))).toEqual({ kind: 'now' })
  })

  it('counts minutes when under three hours away', () => {
    expect(classWhen(monday(at(17, 30)), TODAY, at(17, 30))).toEqual({ kind: 'in_minutes', minutes: 90 })
  })

  it('gives the time later today beyond that', () => {
    expect(classWhen(monday(at(14)), TODAY, at(14))).toEqual({ kind: 'today', time: '19:00' })
  })

  it('says tomorrow, then the day', () => {
    const tuesdayNight = nextClass(groups, '2026-12-01', at(10))!
    expect(classWhen(tuesdayNight, '2026-12-01', at(10))).toEqual({ kind: 'tomorrow', time: '19:00' })
    const fromWednesdayNight = nextClass(groups, '2026-12-02', at(22))!
    expect(classWhen(fromWednesdayNight, '2026-12-02', at(22))).toEqual({
      kind: 'day',
      day: '2026-12-05',
      time: '09:00',
    })
  })
})

describe('eventWhen', () => {
  const [mondayClass] = eventsOn(groups, TODAY)

  it('reads a class later today like the next one', () => {
    expect(eventWhen(mondayClass, TODAY, at(17, 30))).toEqual({ kind: 'in_minutes', minutes: 90 })
  })

  it('says now while it runs', () => {
    expect(eventWhen(mondayClass, TODAY, at(20))).toEqual({ kind: 'now' })
  })

  it('gives the time of a class already over today, never a negative count', () => {
    expect(eventWhen(mondayClass, TODAY, at(22))).toEqual({ kind: 'today', time: '19:00' })
  })

  it('gives the day of a past or a later class', () => {
    expect(eventWhen(mondayClass, '2026-12-03', at(10))).toEqual({ kind: 'day', day: TODAY, time: '19:00' })
    expect(eventWhen(mondayClass, '2026-11-29', at(10))).toEqual({ kind: 'tomorrow', time: '19:00' })
  })
})

describe('eventsOn — a class group without an end date (OOC-218)', () => {
  const openEnded = group({ endDate: null })

  it('keeps putting its classes on the calendar after any date', () => {
    expect(eventsOn([openEnded], '2027-06-07')).toHaveLength(1)
  })

  it('still starts on its first date', () => {
    expect(eventsOn([openEnded], '2026-10-26')).toEqual([])
  })
})
