import * as schema from "@ooc/db";
import { auditLog, supervisionIncidentTypes, supervisionIncidents, teachers } from "@ooc/db";
import { languageKey, type IncidentFields } from "@ooc/domain";
import { drizzle } from "drizzle-orm/node-postgres";
import { asc, eq, isNull, sql } from "drizzle-orm";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { DrizzleSupervisionIncidentRepository } from "./DrizzleSupervisionIncidentRepository.js";

/**
 * Supervision incidents (OOC-173) against a real, migrated Postgres: the
 * eight seeded types, the name index, frozen points across a type change,
 * the summary over the whole filter, and the audit entries — never the
 * description. Every test runs inside a transaction that is always rolled back.
 */

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required: this suite exercises supervision incidents against a real, migrated Postgres.");
}

let pool: pg.Pool;
let db: Db;

beforeAll(() => {
  pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
  db = drizzle(pool, { schema, casing: "snake_case" });
});

afterAll(async () => {
  await pool.end();
});

class RollBack extends Error {}

async function inRolledBackTransaction(fn: (tx: Db) => Promise<void>): Promise<void> {
  await db
    .transaction(async (tx) => {
      await fn(tx as unknown as Db);
      throw new RollBack();
    })
    .catch((error: unknown) => {
      if (!(error instanceof RollBack)) throw error;
    });
}

const MARIA = "ooc173-maria";
const LUCIA = "ooc173-lucia";
const ANA = "018f2b5c-1730-7000-8000-000000000001";
const BETO = "018f2b5c-1730-7000-8000-000000000002";

const teacher = (id: string, firstName: string, nationalId: string) => ({
  id,
  firstName,
  lastName: "Docente",
  email: `${nationalId}@test.local`,
  nationalIdType: "DNI" as const,
  nationalId,
  phone: "+51900000000",
  nationality: "PE",
  addressLine: "Av. Siempre Viva 1",
  city: "Lima",
  country: "PE",
});

async function seed(tx: Db) {
  await tx.execute(
    sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt")
        values (${MARIA}, 'María Supervisora', 'ooc173.maria@test.local', true, 'academic_supervisor', now(), now()),
               (${LUCIA}, 'Lucía Supervisora', 'ooc173.lucia@test.local', true, 'academic_supervisor', now(), now())`,
  );
  await tx.insert(teachers).values([teacher(ANA, "Ana", "91730001"), teacher(BETO, "Beto", "91730002")]);
}

const SEEDED = [
  ["No responde comunicados, mensajes o llamadas", 3, false],
  ["La supervisión tuvo que hacer su tarea (subir grabación, anuncio o notas)", 3, false],
  ["Retraso reiterado en notas o Classroom", 3, false],
  ["Irresponsabilidad (no avisa ausencias, no cumple acuerdos)", 5, false],
  ["Falta de respeto a asesoría o supervisión", 0, true],
  ["Problema con alumnos en clase", 0, true],
  ["Falta ética grave (captar alumnos de la institución)", 0, true],
  ["Otro", 2, false],
];

async function typeId(repo: DrizzleSupervisionIncidentRepository, name: string): Promise<string> {
  return (await repo.types()).find((type) => type.name === name)!.id;
}

const fields = (overrides: Partial<IncidentFields> & { typeId: string }): IncidentFields => ({
  incidentDate: "2026-11-20",
  teacherId: ANA,
  description: "No respondió el anuncio del lunes.",
  ...overrides,
});

describe("DrizzleSupervisionIncidentRepository", () => {
  it("seeds the eight types in order, GRAVE as a mark with no points", async () => {
    const types = await new DrizzleSupervisionIncidentRepository(db).types();
    expect(types.map((type) => [type.name, type.points, type.grave])).toEqual(SEEDED);
    expect(types.map((type) => type.position)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it("refuses a second live type with the same name key", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionIncidentRepository(tx);
      expect(await repo.typeNameTaken(languageKey(" otro "))).toBe(true);
      await expect(
        tx.insert(supervisionIncidentTypes).values({ name: "OTRO", nameKey: "otro", points: 1, grave: false, position: 9 }),
      ).rejects.toThrow();
    });
  });

  it("records, reads and audits an incident without the description in the log", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionIncidentRepository(tx);
      const otro = await typeId(repo, "Otro");
      const { id } = await repo.create({ actorId: MARIA, fields: fields({ typeId: otro }), points: 2, grave: false });
      expect(await repo.findById(id)).toMatchObject({
        recordedByUserId: MARIA,
        recordedByName: "María Supervisora",
        teacherId: ANA,
        teacherName: "Ana Docente",
        typeId: otro,
        typeName: "Otro",
        points: 2,
        grave: false,
        incidentDate: "2026-11-20",
      });
      const [entry] = await tx.select().from(auditLog).where(eq(auditLog.action, "supervision.incident.recorded"));
      expect(entry).toMatchObject({ actorId: MARIA, targetId: id, metadata: { incidentId: id, teacherId: ANA } });
      expect(JSON.stringify(entry!.metadata)).not.toContain("anuncio");
    });
  });

  it("keeps the frozen points after the type changes, and the summary sums them", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionIncidentRepository(tx);
      const noResponde = await typeId(repo, "No responde comunicados, mensajes o llamadas");
      const type = (await repo.typeById(noResponde))!;
      await repo.create({ actorId: MARIA, fields: fields({ typeId: noResponde }), points: type.points, grave: false });
      await repo.updateType({
        actorId: MARIA,
        id: noResponde,
        fields: { ...type, points: 5 },
        nameKey: languageKey(type.name),
        changed: ["points"],
      });
      await repo.create({ actorId: MARIA, fields: fields({ typeId: noResponde }), points: 5, grave: false });
      const { summary, items } = await repo.list({ recordedByUserId: null, page: 1, pageSize: 50 });
      expect(items.map((item) => item.points).sort()).toEqual([3, 5]);
      expect(summary).toMatchObject({ total: 2, points: 8, grave: 0 });
    });
  });

  it("summarizes the whole filter, not the page, by teacher and by type", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionIncidentRepository(tx);
      const otro = await typeId(repo, "Otro");
      const grave = await typeId(repo, "Problema con alumnos en clase");
      await repo.create({ actorId: MARIA, fields: fields({ typeId: otro }), points: 2, grave: false });
      await repo.create({ actorId: MARIA, fields: fields({ typeId: grave, incidentDate: "2026-11-21" }), points: 0, grave: true });
      await repo.create({ actorId: LUCIA, fields: fields({ typeId: otro, teacherId: BETO }), points: 2, grave: false });
      const page = await repo.list({ recordedByUserId: null, page: 1, pageSize: 1 });
      expect(page.items).toHaveLength(1);
      expect(page.items[0]!.incidentDate).toBe("2026-11-21");
      expect(page.total).toBe(3);
      expect(page.summary).toMatchObject({ total: 3, points: 4, grave: 1 });
      expect(page.summary.byTeacher).toEqual([
        { teacherId: ANA, teacherName: "Ana Docente", count: 2, points: 2, grave: 1 },
        { teacherId: BETO, teacherName: "Beto Docente", count: 1, points: 2, grave: 0 },
      ]);
      expect(page.summary.byType).toEqual([
        { typeId: otro, typeName: "Otro", count: 2, points: 4 },
        { typeId: grave, typeName: "Problema con alumnos en clase", count: 1, points: 0 },
      ]);
      expect((await repo.list({ recordedByUserId: LUCIA, page: 1, pageSize: 50 })).total).toBe(1);
    });
  });

  it("filters by month, teacher and type", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionIncidentRepository(tx);
      const otro = await typeId(repo, "Otro");
      const grave = await typeId(repo, "Problema con alumnos en clase");
      await repo.create({ actorId: MARIA, fields: fields({ typeId: otro, incidentDate: "2026-10-31" }), points: 2, grave: false });
      await repo.create({ actorId: MARIA, fields: fields({ typeId: grave }), points: 0, grave: true });
      const base = { recordedByUserId: MARIA, page: 1, pageSize: 50 };
      expect((await repo.list({ ...base, month: "2026-11" })).total).toBe(1);
      expect((await repo.list({ ...base, month: "2026-10" })).total).toBe(1);
      expect((await repo.list({ ...base, teacherId: BETO })).total).toBe(0);
      expect((await repo.list({ ...base, typeId: grave })).summary.grave).toBe(1);
    });
  });

  it("retires an incident out of the list, and a retired type keeps its name on old incidents", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      const repo = new DrizzleSupervisionIncidentRepository(tx);
      const otro = await typeId(repo, "Otro");
      const { id } = await repo.create({ actorId: MARIA, fields: fields({ typeId: otro }), points: 2, grave: false });
      const { id: kept } = await repo.create({ actorId: MARIA, fields: fields({ typeId: otro }), points: 2, grave: false });
      await repo.retire({ actorId: MARIA, id });
      expect(await repo.findById(id)).toBeNull();
      expect((await repo.list({ recordedByUserId: MARIA, page: 1, pageSize: 50 })).total).toBe(1);
      await repo.retireType({ actorId: MARIA, id: otro });
      expect(await repo.typeById(otro)).toBeNull();
      expect(await repo.findById(kept)).toMatchObject({ typeName: "Otro" });
      expect(await repo.liveTypeCount()).toBe(7);
      const actions = (await tx.select({ action: auditLog.action }).from(auditLog).orderBy(asc(auditLog.createdAt))).map((r) => r.action);
      expect(actions).toEqual(expect.arrayContaining(["supervision.incident.retired", "supervision.incident_type.retired"]));
      const live = await tx.select().from(supervisionIncidents).where(isNull(supervisionIncidents.deletedAt));
      expect(live).toHaveLength(1);
    });
  });

  it("names an active teacher only", async () => {
    await inRolledBackTransaction(async (tx) => {
      await seed(tx);
      await tx.update(teachers).set({ status: "inactive" }).where(eq(teachers.id, BETO));
      const repo = new DrizzleSupervisionIncidentRepository(tx);
      expect(await repo.activeTeacher(ANA)).toBe(true);
      expect(await repo.activeTeacher(BETO)).toBe(false);
      await tx.update(teachers).set({ isDemo: true }).where(eq(teachers.id, ANA));
      expect(await repo.activeTeacher(ANA)).toBe(false);
    });
  });
});
