import { describe, expect, it } from "vitest";
import { candidatesFor, nameFragments, nameKey, type RosterTeacher } from "@/scripts/classroom-import/match.js";

/** OOC-221: matching the spreadsheet's names to teacher files, never linking a guess. */

const roster: RosterTeacher[] = [
  { id: "1", name: "Gabriela Cárdenas Ruiz", active: true, classroomAccountId: null },
  { id: "2", name: "Ariana Cárdenas", active: true, classroomAccountId: null },
  { id: "3", name: "Ariana Barbarán", active: true, classroomAccountId: null },
  { id: "4", name: "Mireya Soto", active: true, classroomAccountId: null },
];

describe("classroom import name matching", () => {
  it("compares names without case, accents or stray spaces", () => {
    expect(nameKey("  Ariana   Barbarán ")).toBe("ARIANA BARBARAN");
  });

  it("splits a cell that names more than one person", () => {
    expect(nameFragments("MIREYA /STEFANY ")).toEqual(["MIREYA", "STEFANY"]);
    expect(nameFragments("")).toEqual([]);
  });

  it("finds the one teacher whose name holds every word", () => {
    expect(candidatesFor("ARIANA BARBARAN", roster).map((t) => t.id)).toEqual(["3"]);
    expect(candidatesFor("MIREYA", roster).map((t) => t.id)).toEqual(["4"]);
  });

  it("returns every teacher a loose name fits, so the caller leaves it to a person", () => {
    expect(candidatesFor("ARIANA", roster).map((t) => t.id).sort()).toEqual(["2", "3"]);
    expect(candidatesFor("CARDENAS", roster).map((t) => t.id).sort()).toEqual(["1", "2"]);
  });

  it("prefers the same name word for word over a looser fit", () => {
    expect(candidatesFor("ARIANA CARDENAS", roster).map((t) => t.id)).toEqual(["2"]);
  });

  it("finds nobody for a name not on file", () => {
    expect(candidatesFor("STEFANY", roster)).toEqual([]);
  });
});
