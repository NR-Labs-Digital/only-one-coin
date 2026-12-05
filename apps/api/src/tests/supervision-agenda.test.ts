import { blockWindow, blocksOfSlot, buildAgenda, slotInBlockWindow, hasClassOn, weekdayOf, type AgendaRun } from "@ooc/domain";
import { describe, expect, it } from "vitest";

/**
 * The supervisor's day (OOC-172): which time block a class falls in, whether
 * a run has class on a day, and the agenda built from the assigned runs.
 */

const BLOCKS = ["07:00", "09:30", "11:00", "16:30", "17:45", "19:00", "20:10", "21:20", "22:30"];

const slot = (startTime: string, endTime: string, weekday: AgendaRun["slots"][number]["weekday"] = "tue") => ({
  weekday,
  startTime,
  endTime,
});

function run(overrides: Partial<AgendaRun> = {}): AgendaRun {
  return {
    classGroupModuleId: "run-1",
    classGroupCode: "A-00042",
    courseName: "Inglés",
    teacherId: "0195f5d2-0000-7000-8000-0000000173a1",
    teacherName: "Ana Ruiz",
    module: 2,
    fullCourse: false,
    slots: [slot("19:00", "21:00")],
    classGroupStatus: "in_progress",
    startsOn: "2026-11-02",
    endsOn: "2026-12-31",
    moduleEndsOn: null,
    studentCount: 12,
    classroomLinks: [{ module: 2, url: "https://classroom.google.com/c/abc" }],
    meetUrl: null,
    supervisorUserId: "maria",
    supervisorName: "María",
    ...overrides,
  };
}

describe("weekdayOf", () => {
  it("names the weekday of a calendar day", () => {
    expect(weekdayOf("2026-12-01")).toBe("tue");
    expect(weekdayOf("2026-12-06")).toBe("sun");
  });
});

describe("blocksOfSlot", () => {
  it.each([
    ["19:00", "21:00", ["19:00", "20:10"]],
    ["19:00", "20:00", ["19:00"]],
    ["09:30", "11:30", ["09:30", "11:00"]],
    ["18:00", "19:00", ["17:45"]],
    ["06:00", "07:00", ["07:00"]],
    ["23:30", "23:59", ["22:30"]],
    ["08:15", "09:00", ["07:00"]],
  ])("puts %s–%s in %j", (start, end, expected) => {
    expect(blocksOfSlot(BLOCKS, slot(start, end))).toEqual(expected);
  });

  it("does not depend on the order the blocks are stored in", () => {
    expect(blocksOfSlot([...BLOCKS].reverse(), slot("19:00", "21:00"))).toEqual(["19:00", "20:10"]);
  });
});

describe("hasClassOn", () => {
  const TUESDAY = "2026-12-01";

  it("needs a student", () => {
    expect(hasClassOn(run(), TUESDAY, TUESDAY)).toBe(true);
    expect(hasClassOn(run({ studentCount: 0 }), TUESDAY, TUESDAY)).toBe(false);
  });

  it("needs a slot on the day's weekday", () => {
    expect(hasClassOn(run(), "2026-12-02", "2026-12-02")).toBe(false);
  });

  it("stays within the class group's dates and the module's end", () => {
    expect(hasClassOn(run({ startsOn: "2026-12-02" }), TUESDAY, TUESDAY)).toBe(false);
    expect(hasClassOn(run({ endsOn: "2026-11-30" }), TUESDAY, TUESDAY)).toBe(false);
    expect(hasClassOn(run({ moduleEndsOn: "2026-11-30" }), TUESDAY, TUESDAY)).toBe(false);
    expect(hasClassOn(run({ moduleEndsOn: TUESDAY }), TUESDAY, TUESDAY)).toBe(true);
  });

  it("counts a finished class group only for a day already past", () => {
    expect(hasClassOn(run({ classGroupStatus: "finished" }), TUESDAY, TUESDAY)).toBe(false);
    expect(hasClassOn(run({ classGroupStatus: "finished" }), TUESDAY, "2026-12-02")).toBe(true);
  });

  it("never counts a class group not yet running", () => {
    expect(hasClassOn(run({ classGroupStatus: "enrolling" }), TUESDAY, TUESDAY)).toBe(false);
    expect(hasClassOn(run({ classGroupStatus: "draft" }), TUESDAY, TUESDAY)).toBe(false);
  });
});

describe("buildAgenda", () => {
  const TUESDAY = "2026-12-01";

  it("lists every block, and a class in each block it occupies, done in all of them", () => {
    const agenda = buildAgenda({
      blocks: BLOCKS,
      day: TUESDAY,
      today: TUESDAY,
      runs: [run()],
      done: new Map([["maria:run-1", "sup-1"]]),
    });
    expect(agenda.day).toBe(TUESDAY);
    expect(agenda.blocks.map((block) => block.time)).toEqual(BLOCKS);
    const withClass = agenda.blocks.filter((block) => block.entries.length > 0);
    expect(withClass.map((block) => block.time)).toEqual(["19:00", "20:10"]);
    expect(withClass.every((block) => block.entries[0]!.supervisionId === "sup-1")).toBe(true);
  });

  it("gives each supervisor of the same run her own entry", () => {
    const agenda = buildAgenda({
      blocks: BLOCKS,
      day: TUESDAY,
      today: TUESDAY,
      runs: [run(), run({ supervisorUserId: "coord", supervisorName: "Coordinación" })],
      done: new Map([["coord:run-1", "sup-9"]]),
    });
    const block = agenda.blocks.find((b) => b.time === "19:00")!;
    expect(block.entries.map((entry) => [entry.supervisorUserId, entry.supervisionId])).toEqual([
      ["coord", "sup-9"],
      ["maria", null],
    ]);
  });

  it("lists the classrooms of every running run with students, whatever the day", () => {
    const agenda = buildAgenda({
      blocks: BLOCKS,
      day: "2026-12-02",
      today: "2026-12-02",
      runs: [run(), run({ classGroupModuleId: "run-2", classGroupCode: "A-00050", studentCount: 0 })],
      done: new Map(),
    });
    expect(agenda.classrooms.map((entry) => entry.classGroupModuleId)).toEqual(["run-1"]);
    expect(agenda.blocks.every((block) => block.entries.length === 0)).toBe(true);
  });
});

describe("blockWindow", () => {
  it("is not a window for a block that is not configured or not HH:MM", () => {
    expect(blockWindow(BLOCKS, "10:00")).toBeNull();
    expect(blockWindow(BLOCKS, "9:30")).toBeNull();
  });

  it("puts a slot in a block exactly when blocksOfSlot does", () => {
    const times: string[] = [];
    for (let minutes = 6 * 60; minutes <= 23 * 60 + 30; minutes += 5) {
      times.push(`${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`);
    }
    for (const startTime of times) {
      for (const endTime of times.filter((time) => time > startTime).filter((_, i) => i % 6 === 0)) {
        const occupied = blocksOfSlot(BLOCKS, slot(startTime, endTime));
        for (const block of BLOCKS) {
          expect(slotInBlockWindow(blockWindow(BLOCKS, block)!, slot(startTime, endTime)), `${startTime}-${endTime} ${block}`).toBe(
            occupied.includes(block),
          );
        }
      }
    }
  });
});
