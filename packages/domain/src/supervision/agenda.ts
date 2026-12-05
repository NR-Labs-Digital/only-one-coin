import type { ClassGroupStatus } from "../catalog/ClassGroup.js";
import type { ClassroomLink, WeeklySlot } from "../catalog/classGroupTeaching.js";

/**
 * The supervisor's day (OOC-172). Each assigned run with class on the day
 * goes in the time block nearest its start — and in the following blocks it
 * still covers — and is marked done only for that day. The blocks are data
 * (`platform_settings.supervision_blocks`); every day is a Lima calendar day.
 */

export type Weekday = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

const WEEKDAYS: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** `YYYY-MM-DD` → its weekday, by calendar arithmetic (no time zone involved). */
export function weekdayOf(day: string): Weekday {
  const [year, month, date] = day.split("-").map(Number);
  return WEEKDAYS[new Date(Date.UTC(year!, month! - 1, date!)).getUTCDay()]!;
}

const minutesOf = (time: string): number => {
  const [hours, minutes] = time.split(":").map(Number);
  return hours! * 60 + minutes!;
};

/**
 * The blocks a slot occupies: the one nearest its start (a tie goes to the
 * earlier), then every later block that starts before the slot ends — a
 * two-hour class takes two blocks.
 */
export function blocksOfSlot(blocks: string[], slot: WeeklySlot): string[] {
  const sorted = [...blocks].sort((a, b) => minutesOf(a) - minutesOf(b));
  if (sorted.length === 0) return [];
  const start = minutesOf(slot.startTime);
  const end = minutesOf(slot.endTime);
  let nearest = 0;
  for (let i = 1; i < sorted.length; i++) {
    if (Math.abs(minutesOf(sorted[i]!) - start) < Math.abs(minutesOf(sorted[nearest]!) - start)) nearest = i;
  }
  return [sorted[nearest]!, ...sorted.slice(nearest + 1).filter((block) => minutesOf(block) < end)];
}

/**
 * A block as a condition on a slot's minutes, for a filter that runs in SQL
 * (the assignment board's *Horario*): a slot occupies the block exactly when
 * `blocksOfSlot` would put it there. Bounds are doubled minutes, so a midpoint
 * between two blocks stays an integer.
 *
 * The slot occupies it when its start is nearest this block —
 * `twiceAfter < 2·start <= twiceAtMost` (a tie goes to the earlier block) —
 * or when its start is nearest an earlier block (`2·start <= twiceAfter`) and
 * the block starts before the slot ends (`minutes < end`). Null bounds are
 * open: the first block has no lower one, the last no upper one.
 */
export interface BlockWindow {
  minutes: number;
  twiceAfter: number | null;
  twiceAtMost: number | null;
}

/** The window of `block`, or null when it is not one of the blocks. */
export function blockWindow(blocks: string[], block: string): BlockWindow | null {
  if (!/^\d{2}:\d{2}$/.test(block)) return null;
  const sorted = [...new Set(blocks)].map(minutesOf).sort((a, b) => a - b);
  const minutes = minutesOf(block);
  const index = sorted.indexOf(minutes);
  if (index === -1) return null;
  const previous = sorted[index - 1];
  const next = sorted[index + 1];
  return {
    minutes,
    twiceAfter: previous === undefined ? null : previous + minutes,
    twiceAtMost: next === undefined ? null : minutes + next,
  };
}

/** Whether the slot occupies the block of `window` — `blocksOfSlot`, read from the window. */
export function slotInBlockWindow(window: BlockWindow, slot: WeeklySlot): boolean {
  const twiceStart = minutesOf(slot.startTime) * 2;
  const afterLower = window.twiceAfter === null || twiceStart > window.twiceAfter;
  const atMostUpper = window.twiceAtMost === null || twiceStart <= window.twiceAtMost;
  if (afterLower) return atMostUpper;
  return window.minutes < minutesOf(slot.endTime);
}

/** An assigned run as the agenda reads it: one per run and supervisor. */
export interface AgendaRun {
  classGroupModuleId: string;
  classGroupCode: string;
  courseName: string;
  /** The run's teacher — what an incident opened from the agenda names (OOC-173). */
  teacherId: string;
  teacherName: string;
  module: number | null;
  fullCourse: boolean;
  slots: WeeklySlot[];
  classGroupStatus: ClassGroupStatus;
  /** Lima calendar days; null when unset. */
  startsOn: string | null;
  endsOn: string | null;
  moduleEndsOn: string | null;
  /** Confirmed seats in the run. */
  studentCount: number;
  classroomLinks: ClassroomLink[];
  meetUrl: string | null;
  supervisorUserId: string;
  supervisorName: string;
}

export interface AgendaEntry extends AgendaRun {
  /** The live supervision of this supervisor, run and day; null while not supervised. */
  supervisionId: string | null;
}

export interface Agenda {
  day: string;
  classrooms: AgendaEntry[];
  blocks: { time: string; entries: AgendaEntry[] }[];
}

/**
 * Whether the run has class on the day: a slot on its weekday, a student in
 * it, the class group running — or finished, for a day already past, so the
 * last class can be filled in late — and the day inside the class group's
 * dates and not after the module ends.
 */
export function hasClassOn(run: AgendaRun, day: string, today: string): boolean {
  const weekday = weekdayOf(day);
  if (!run.slots.some((slot) => slot.weekday === weekday)) return false;
  if (run.studentCount <= 0) return false;
  const running = run.classGroupStatus === "in_progress" || (run.classGroupStatus === "finished" && day < today);
  if (!running) return false;
  if (run.startsOn !== null && day < run.startsOn) return false;
  if (run.endsOn !== null && day > run.endsOn) return false;
  if (run.moduleEndsOn !== null && day > run.moduleEndsOn) return false;
  return true;
}

const doneKey = (run: AgendaRun) => `${run.supervisorUserId}:${run.classGroupModuleId}`;

export function buildAgenda(input: {
  blocks: string[];
  day: string;
  today: string;
  runs: AgendaRun[];
  /** `${supervisorUserId}:${classGroupModuleId}` → the supervision id of that day. */
  done: Map<string, string>;
}): Agenda {
  const entryOf = (run: AgendaRun): AgendaEntry => ({ ...run, supervisionId: input.done.get(doneKey(run)) ?? null });
  const byCode = (a: AgendaEntry, b: AgendaEntry) =>
    a.classGroupCode.localeCompare(b.classGroupCode) || a.supervisorName.localeCompare(b.supervisorName, "es");

  const classrooms = input.runs
    .filter((run) => run.classGroupStatus === "in_progress" && run.studentCount > 0)
    .map(entryOf)
    .sort(byCode);

  const weekday = weekdayOf(input.day);
  const sortedBlocks = [...input.blocks].sort((a, b) => minutesOf(a) - minutesOf(b));
  const perBlock = new Map<string, { start: number; entry: AgendaEntry }[]>(sortedBlocks.map((time) => [time, []]));
  for (const run of input.runs) {
    if (!hasClassOn(run, input.day, input.today)) continue;
    const entry = entryOf(run);
    const placed = new Set<string>();
    for (const slot of run.slots.filter((s) => s.weekday === weekday)) {
      for (const time of blocksOfSlot(sortedBlocks, slot)) {
        if (placed.has(time)) continue;
        placed.add(time);
        perBlock.get(time)!.push({ start: minutesOf(slot.startTime), entry });
      }
    }
  }

  return {
    day: input.day,
    classrooms,
    blocks: sortedBlocks.map((time) => ({
      time,
      entries: perBlock
        .get(time)!
        .sort((a, b) => a.start - b.start || byCode(a.entry, b.entry))
        .map(({ entry }) => entry),
    })),
  };
}
