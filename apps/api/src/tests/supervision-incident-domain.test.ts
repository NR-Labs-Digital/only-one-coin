import {
  CorrectIncidentUseCase,
  CreateIncidentTypeUseCase,
  GetIncidentUseCase,
  RecordIncidentUseCase,
  RetireIncidentTypeUseCase,
  SupervisionIncidentDateInFutureError,
  SupervisionIncidentFieldInvalidError,
  SupervisionIncidentNotFoundError,
  SupervisionIncidentTeacherNotEligibleError,
  SupervisionIncidentTypeLastError,
  SupervisionIncidentTypeNameTakenError,
  SupervisionIncidentTypeNotFoundError,
  UpdateIncidentTypeUseCase,
  languageKey,
  normalizeIncidentFields,
  normalizeIncidentTypeFields,
  type IncidentFields,
  type IncidentFilter,
  type IncidentRecord,
  type IncidentType,
  type IncidentTypeFields,
  type ISupervisionIncidentRepository,
} from "@ooc/domain";
import { describe, expect, it } from "vitest";

/**
 * Supervision incidents (OOC-173): a teacher's lapse outside the observed
 * class, with the type's points and GRAVE mark frozen on the day it was
 * recorded. The scope is the supervision's: one's own, widened by view_all
 * and edit_all from the session.
 */

const NOW = () => new Date("2026-12-01T20:00:00.000Z"); // 1 December in Lima
const ANA = "0195f5d2-0000-7000-8000-0000000173a1";
const BETO = "0195f5d2-0000-7000-8000-0000000173a2";
const NO_RESPONDE = "0195f5d2-0000-7000-8000-0000000173b1";
const GRAVE = "0195f5d2-0000-7000-8000-0000000173b2";
const OTRO = "0195f5d2-0000-7000-8000-0000000173b3";

class InMemoryIncidents implements ISupervisionIncidentRepository {
  typeRows = new Map<string, IncidentType>([
    [NO_RESPONDE, { id: NO_RESPONDE, name: "No responde comunicados", points: 3, grave: false, position: 1 }],
    [GRAVE, { id: GRAVE, name: "Falta ética grave", points: 0, grave: true, position: 2 }],
    [OTRO, { id: OTRO, name: "Otro", points: 2, grave: false, position: 3 }],
  ]);
  activeTeachers = new Set([ANA]);
  records = new Map<string, IncidentRecord>();
  created: { actorId: string; fields: IncidentFields; points: number; grave: boolean }[] = [];
  updates: { id: string; points: number; grave: boolean; changed: string[] }[] = [];
  typeWrites: { kind: string; id?: string; fields?: IncidentTypeFields }[] = [];

  types() {
    return Promise.resolve([...this.typeRows.values()]);
  }
  typeById(id: string) {
    return Promise.resolve(this.typeRows.get(id) ?? null);
  }
  typeNameTaken(nameKey: string, exceptId?: string) {
    return Promise.resolve([...this.typeRows.values()].some((t) => t.id !== exceptId && languageKey(t.name) === nameKey));
  }
  createType(input: { actorId: string; fields: IncidentTypeFields; nameKey: string }) {
    this.typeWrites.push({ kind: "create", fields: input.fields });
    return Promise.resolve({ id: "new-type" });
  }
  updateType(input: { actorId: string; id: string; fields: IncidentTypeFields; nameKey: string; changed: string[] }) {
    this.typeWrites.push({ kind: "update", id: input.id, fields: input.fields });
    return Promise.resolve();
  }
  retireType(input: { actorId: string; id: string }) {
    this.typeWrites.push({ kind: "retire", id: input.id });
    this.typeRows.delete(input.id);
    return Promise.resolve();
  }
  liveTypeCount() {
    return Promise.resolve(this.typeRows.size);
  }
  activeTeacher(id: string) {
    return Promise.resolve(this.activeTeachers.has(id));
  }
  create(input: { actorId: string; fields: IncidentFields; points: number; grave: boolean }) {
    this.created.push(input);
    return Promise.resolve({ id: "new-incident" });
  }
  findById(id: string) {
    return Promise.resolve(this.records.get(id) ?? null);
  }
  update(input: { actorId: string; id: string; fields: IncidentFields; points: number; grave: boolean; changed: string[] }) {
    this.updates.push({ id: input.id, points: input.points, grave: input.grave, changed: input.changed });
    return Promise.resolve();
  }
  retire() {
    return Promise.resolve();
  }
  list(_filter: IncidentFilter) {
    return Promise.resolve({
      items: [...this.records.values()],
      total: this.records.size,
      summary: { total: 0, points: 0, grave: 0, byTeacher: [], byType: [] },
    });
  }
}

const fields = (overrides: Partial<IncidentFields> = {}): IncidentFields => ({
  incidentDate: "2026-11-30",
  teacherId: ANA,
  typeId: NO_RESPONDE,
  description: "No respondió el anuncio del lunes.",
  ...overrides,
});

function recorded(overrides: Partial<IncidentRecord> = {}): IncidentRecord {
  return {
    ...fields(),
    id: "inc-1",
    recordedByUserId: "maria",
    recordedByName: "María",
    teacherName: "Ana Ruiz",
    typeName: "No responde comunicados",
    points: 3,
    grave: false,
    createdAt: new Date("2026-11-30T20:00:00.000Z"),
    updatedAt: new Date("2026-11-30T20:00:00.000Z"),
    ...overrides,
  };
}

describe("normalizeIncidentFields", () => {
  it("trims the description and refuses an empty or too long one", () => {
    expect(normalizeIncidentFields(fields({ description: "  Faltó.  " }), "2026-12-01").description).toBe("Faltó.");
    for (const description of ["   ", "x".repeat(5001)]) {
      expect(() => normalizeIncidentFields(fields({ description }), "2026-12-01")).toThrow(
        expect.objectContaining({ path: "description" }),
      );
    }
    expect(() => normalizeIncidentFields(fields({ description: "" }), "2026-12-01")).toThrow(
      SupervisionIncidentFieldInvalidError,
    );
  });

  it("refuses a day after today", () => {
    expect(() => normalizeIncidentFields(fields({ incidentDate: "2026-12-02" }), "2026-12-01")).toThrow(
      SupervisionIncidentDateInFutureError,
    );
  });
});

describe("normalizeIncidentTypeFields", () => {
  it.each([
    [{ name: "  " }, "name"],
    [{ points: -1 }, "points"],
    [{ points: 2.5 }, "points"],
    [{ points: 101 }, "points"],
    [{ position: -1 }, "position"],
    // GRAVE is a mark, not a number (OOC-214): a GRAVE type carries no points.
    [{ grave: true, points: 3 }, "points"],
  ])("refuses %j", (overrides, path) => {
    expect(() => normalizeIncidentTypeFields({ name: "Otro", points: 2, grave: false, position: 1, ...overrides })).toThrow(
      expect.objectContaining({ path }),
    );
  });
});

describe("incident use cases", () => {
  it("records with the type's points and grave frozen", async () => {
    const repo = new InMemoryIncidents();
    const record = new RecordIncidentUseCase(repo, NOW);
    await record.run({ actorId: "maria", fields: fields() });
    await record.run({ actorId: "maria", fields: fields({ typeId: GRAVE }) });
    expect(repo.created.map((c) => [c.actorId, c.points, c.grave])).toEqual([
      ["maria", 3, false],
      ["maria", 0, true],
    ]);
  });

  it("refuses a retired type and an inactive teacher", async () => {
    const repo = new InMemoryIncidents();
    const record = new RecordIncidentUseCase(repo, NOW);
    await expect(record.run({ actorId: "maria", fields: fields({ typeId: "gone" }) })).rejects.toBeInstanceOf(
      SupervisionIncidentTypeNotFoundError,
    );
    await expect(record.run({ actorId: "maria", fields: fields({ teacherId: BETO }) })).rejects.toBeInstanceOf(
      SupervisionIncidentTeacherNotEligibleError,
    );
    expect(repo.created).toEqual([]);
  });

  it("refreezes from the new type when the type changes", async () => {
    const repo = new InMemoryIncidents();
    repo.records.set("inc-1", recorded());
    await new CorrectIncidentUseCase(repo, NOW).run({
      id: "inc-1",
      actorId: "maria",
      canEditAll: false,
      fields: fields({ typeId: GRAVE }),
    });
    expect(repo.updates).toEqual([{ id: "inc-1", points: 0, grave: true, changed: ["typeId"] }]);
  });

  it("keeps the frozen numbers when the type stays, even if the type changed since", async () => {
    const repo = new InMemoryIncidents();
    repo.records.set("inc-1", recorded());
    repo.typeRows.set(NO_RESPONDE, { ...repo.typeRows.get(NO_RESPONDE)!, points: 5 });
    await new CorrectIncidentUseCase(repo, NOW).run({
      id: "inc-1",
      actorId: "maria",
      canEditAll: false,
      fields: fields({ description: "Tampoco respondió el martes." }),
    });
    expect(repo.updates).toEqual([{ id: "inc-1", points: 3, grave: false, changed: ["description"] }]);
  });

  it("keeps a teacher who left the board when the teacher does not change, and refuses switching to one", async () => {
    const repo = new InMemoryIncidents();
    repo.records.set("inc-1", recorded({ teacherId: BETO }));
    const correct = new CorrectIncidentUseCase(repo, NOW);
    await correct.run({
      id: "inc-1",
      actorId: "maria",
      canEditAll: false,
      fields: fields({ teacherId: BETO, description: "Otra cosa." }),
    });
    expect(repo.updates).toHaveLength(1);
    repo.records.set("inc-2", recorded({ id: "inc-2" }));
    await expect(
      correct.run({ id: "inc-2", actorId: "maria", canEditAll: false, fields: fields({ teacherId: BETO }) }),
    ).rejects.toBeInstanceOf(SupervisionIncidentTeacherNotEligibleError);
  });

  it("writes nothing when the correction changes nothing", async () => {
    const repo = new InMemoryIncidents();
    repo.records.set("inc-1", recorded());
    await new CorrectIncidentUseCase(repo, NOW).run({ id: "inc-1", actorId: "maria", canEditAll: false, fields: fields() });
    expect(repo.updates).toEqual([]);
  });

  it("hides someone else's incident without the widening permission", async () => {
    const repo = new InMemoryIncidents();
    repo.records.set("inc-1", recorded());
    await expect(new GetIncidentUseCase(repo).run({ id: "inc-1", actorId: "lucia", canViewAll: false })).rejects.toBeInstanceOf(
      SupervisionIncidentNotFoundError,
    );
    await expect(new GetIncidentUseCase(repo).run({ id: "inc-1", actorId: "lucia", canViewAll: true })).resolves.toMatchObject({
      id: "inc-1",
    });
    await expect(
      new CorrectIncidentUseCase(repo, NOW).run({ id: "inc-1", actorId: "lucia", canEditAll: false, fields: fields() }),
    ).rejects.toBeInstanceOf(SupervisionIncidentNotFoundError);
  });
});

describe("incident type use cases", () => {
  it("refuses a name another live type has, ignoring case, accents and spaces", async () => {
    const repo = new InMemoryIncidents();
    await expect(
      new CreateIncidentTypeUseCase(repo).run({ actorId: "coord", fields: { name: " otro ", points: 1, grave: false, position: 9 } }),
    ).rejects.toBeInstanceOf(SupervisionIncidentTypeNameTakenError);
    await expect(
      new UpdateIncidentTypeUseCase(repo).run({
        actorId: "coord",
        id: GRAVE,
        fields: { name: "Ótro", points: 0, grave: true, position: 2 },
      }),
    ).rejects.toBeInstanceOf(SupervisionIncidentTypeNameTakenError);
    // A type keeps its own name.
    await new UpdateIncidentTypeUseCase(repo).run({
      actorId: "coord",
      id: OTRO,
      fields: { name: "Otro", points: 4, grave: false, position: 3 },
    });
    expect(repo.typeWrites).toEqual([{ kind: "update", id: OTRO, fields: { name: "Otro", points: 4, grave: false, position: 3 } }]);
  });

  it("refuses retiring the last live type", async () => {
    const repo = new InMemoryIncidents();
    const retire = new RetireIncidentTypeUseCase(repo);
    await retire.run({ actorId: "coord", id: NO_RESPONDE });
    await retire.run({ actorId: "coord", id: GRAVE });
    await expect(retire.run({ actorId: "coord", id: OTRO })).rejects.toBeInstanceOf(SupervisionIncidentTypeLastError);
  });
});
