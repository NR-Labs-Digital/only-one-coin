import type { Enrollment } from './types'
import { limaDay, limaInstant } from './overview'

/**
 * Which of the student's classes is on the air right now — the home lights the
 * Meet up for it. Read from the class group's weekly schedule (Lima time,
 * CLAUDE.md §6), never from a stored "live" flag: there is no integration with
 * Google Meet (CLAUDE.md §2), so "live" means "inside the scheduled slot".
 *
 * The door opens a few minutes early, so a student who arrives on time finds
 * the button already lit.
 */

export const EARLY_MINUTES = 10

export interface LiveClass {
  enrollmentId: string
  courseName: string
  classGroupName: string
  /** "HH:mm" in Lima — when the slot ends. */
  endsAt: string
  /** The Meet when coordination pasted one; else the single Classroom. */
  url: string
  /** True when `url` is the Meet itself, false when it is the Classroom. */
  isMeet: boolean
}

/** What the check reads of an enrollment — small enough to hand to the browser. */
export type LiveCandidate = Pick<Enrollment, 'id' | 'status' | 'classAccessLock'> & {
  course: Pick<Enrollment['course'], 'name'>
  classGroup: Pick<
    Enrollment['classGroup'],
    'name' | 'schedule' | 'startDate' | 'endDate' | 'meetUrl' | 'classroomLinks'
  >
}

export function toLiveCandidate(e: Enrollment): LiveCandidate {
  const { name, schedule, startDate, endDate, meetUrl, classroomLinks } = e.classGroup
  return {
    id: e.id,
    status: e.status,
    classAccessLock: e.classAccessLock,
    course: { name: e.course.name },
    classGroup: { name, schedule, startDate, endDate, meetUrl, classroomLinks },
  }
}

export function liveClasses(enrollments: readonly LiveCandidate[], now: Date): LiveClass[] {
  const today = limaDay(now)
  const weekday = new Date(today).getUTCDay()
  const at = now.getTime()
  const live: LiveClass[] = []

  for (const e of enrollments) {
    // Only a seat that may go to class: active, no padlock (OOC-86).
    if (e.status !== 'active' || e.classAccessLock !== null) continue
    const { startDate, endDate, schedule, meetUrl, classroomLinks } = e.classGroup
    if (startDate && today < limaDay(new Date(startDate))) continue
    if (endDate && today > limaDay(new Date(endDate))) continue
    const url = meetUrl ?? (classroomLinks.length === 1 ? classroomLinks[0]!.url : null)
    if (!url) continue

    const slot = schedule.find(
      (s) =>
        s.weekday === weekday &&
        at >= limaInstant(today, s.startTime) - EARLY_MINUTES * 60_000 &&
        at < limaInstant(today, s.endTime),
    )
    if (!slot) continue
    live.push({
      enrollmentId: e.id,
      courseName: e.course.name,
      classGroupName: e.classGroup.name,
      endsAt: slot.endTime,
      url,
      isMeet: meetUrl !== null,
    })
  }
  return live
}
