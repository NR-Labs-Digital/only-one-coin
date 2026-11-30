import { addDays, eventsOn, weekDays, type AgendaClassGroup, type AgendaEvent } from '@/lib/agenda'

/**
 * The teacher's class day, derived from the class groups — never stored:
 * the class happening now or the next one, and this week's classes. Only
 * running class groups count (a finished one has no more classes).
 *
 * "Today" and "now" come in as arguments — a Lima calendar day and minutes
 * since midnight, read on the server — so the page renders the same on the
 * server and in the browser, wherever the teacher is (CLAUDE.md §6, Lima).
 */

export type ClassMoment = { event: AgendaEvent; state: 'now' | 'next' }

/** How far a class is, for its label — resolved into words by the locale. */
export type ClassWhen =
  | { kind: 'now' }
  | { kind: 'in_minutes'; minutes: number }
  | { kind: 'today'; time: string }
  | { kind: 'tomorrow'; time: string }
  | { kind: 'day'; day: string; time: string }

/** Below this, the label counts minutes ("in 90 min"); beyond, it gives the time. */
const SOON_MINUTES = 180

function running(groups: AgendaClassGroup[]): AgendaClassGroup[] {
  return groups.filter((group) => group.status === 'in_progress')
}

/** The class running now, else the first one still to start, looking `horizonDays` ahead. */
export function nextClass(
  groups: AgendaClassGroup[],
  today: string,
  nowMinutes: number,
  horizonDays = 60,
): ClassMoment | null {
  const live = running(groups)
  if (live.length === 0) return null

  const todays = eventsOn(live, today)
  const current = todays.find(
    (event) => event.startMinutes <= nowMinutes && nowMinutes < event.startMinutes + event.durationMinutes,
  )
  if (current) return { event: current, state: 'now' }

  const laterToday = todays.find((event) => event.startMinutes > nowMinutes)
  if (laterToday) return { event: laterToday, state: 'next' }

  for (let offset = 1; offset <= horizonDays; offset++) {
    const [first] = eventsOn(live, addDays(today, offset))
    if (first) return { event: first, state: 'next' }
  }
  return null
}

/** The seven days of the week `today` is in, Monday first, empty days included. */
export function weekClasses(
  groups: AgendaClassGroup[],
  today: string,
): { day: string; events: AgendaEvent[] }[] {
  const live = running(groups)
  return weekDays(today).map((day) => ({ day, events: eventsOn(live, day) }))
}

export function classWhen(moment: ClassMoment, today: string, nowMinutes: number): ClassWhen {
  if (moment.state === 'now') return { kind: 'now' }
  const { day, startTime, startMinutes } = moment.event
  if (day === today) {
    const minutes = startMinutes - nowMinutes
    return minutes < SOON_MINUTES ? { kind: 'in_minutes', minutes } : { kind: 'today', time: startTime }
  }
  if (day === addDays(today, 1)) return { kind: 'tomorrow', time: startTime }
  return { kind: 'day', day, time: startTime }
}

/** When any one class is — the calendar's dialog, a past class included (no negative countdown). */
export function eventWhen(event: AgendaEvent, today: string, nowMinutes: number): ClassWhen {
  if (event.day === today) {
    if (event.startMinutes <= nowMinutes && nowMinutes < event.startMinutes + event.durationMinutes) return { kind: 'now' }
    if (event.startMinutes < nowMinutes) return { kind: 'today', time: event.startTime }
  }
  return classWhen({ event, state: 'next' }, today, nowMinutes)
}
