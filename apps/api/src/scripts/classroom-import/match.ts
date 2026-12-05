// How a teacher name typed in the coordination's spreadsheet is matched to a
// teacher file (OOC-221). Pure, so it is tested on its own.

/** Upper case, no accents, letters and spaces only — how two spellings of a name are compared. */
export function nameKey(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** A cell may name more than one person ("MIREYA /STEFANY"). */
export function nameFragments(cell: string): string[] {
  return cell
    .split(/[/,;&]/)
    .map(nameKey)
    .filter((fragment) => fragment !== "");
}

export interface RosterTeacher {
  id: string;
  name: string;
  active: boolean;
  classroomAccountId: string | null;
}

/** The teachers whose name holds every word of the fragment. */
export function candidatesFor(fragment: string, roster: RosterTeacher[]): RosterTeacher[] {
  const words = fragment.split(" ");
  const matches = roster.filter((teacher) => {
    const own = new Set(nameKey(teacher.name).split(" "));
    return words.every((word) => own.has(word));
  });
  // The same name word for word wins over a looser match.
  const exact = matches.filter((teacher) => nameKey(teacher.name) === fragment);
  return exact.length > 0 ? exact : matches;
}
