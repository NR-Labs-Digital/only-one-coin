import * as schema from "@ooc/db";
import {
  academicPeriods,
  assessmentSchemes,
  auditLog,
  classGroupModules,
  classGroups,
  courses,
  currentGrades,
  enrollments,
  gradeCorrections,
  grades,
  outbox,
  planPrices,
  plans,
  students,
} from "@ooc/db";
import {
  ApplyProgressionUseCase,
  PreviewProgressionUseCase,
  CatalogClassGroupNotFoundError,
  CorrectClassGroupGradeUseCase,
  GetOwnClassGroupUseCase,
  ListClassGroupGradesUseCase,
  GetTeachingSummaryUseCase,
  ListOwnClassGroupStudentsUseCase,
  ListOwnClassGroupsUseCase,
  ListOwnClassGroupGradesUseCase,
  RecordOwnClassGroupGradesUseCase,
  Teacher,
  type CreateTeacherDTO,
  SubmitOwnGradeRegisterUseCase,
  ConfirmGradeRegisterUseCase,
  ReturnGradeRegisterUseCase,
  EditOwnClassGroupGradeUseCase,
  computeExamGrade,
} from "@ooc/domain";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { seedLanguages } from "@/tests/fixtures/languages.js";
import { ClassGroupRosterQuery } from "@/infra/persistence/catalog/ClassGroupRosterQuery.js";
import { DrizzleTeacherRepository } from "@/infra/persistence/teacher/DrizzleTeacherRepository.js";
import { DrizzleTeachingReader } from "./DrizzleTeachingReader.js";
import { DrizzleGradeRegisterRepository } from "./DrizzleGradeRegisterRepository.js";
import { DrizzleProgressionRepository } from "./DrizzleProgressionRepository.js";
import { DrizzleAssessmentSchemeRepository } from "./DrizzleAssessmentSchemeRepository.js";
import { DrizzleGradeRepository } from "./DrizzleGradeRepository.js";
import { DrizzleCourseRepository } from "@/infra/persistence/catalog/DrizzleCourseRepository.js";
import { ListCoursesQuery } from "@/infra/persistence/catalog/ListCoursesQuery.js";
import { DrizzlePlatformSettingsRepository } from "@/infra/persistence/platform/DrizzlePlatformSettingsRepository.js";
import { seedModuleRuns } from "@/tests/fixtures/classGroupModules.js";

/**
 * The docente portal's acceptance gate (OOC-82, Sessão 36): a teacher sees
 * exactly their own class groups — read through the real usecases over the
 * real adapters, against a real, migrated Postgres. Teacher A asking for
 * teacher B's class group or roster, by putting B's id where A's would go,
 * gets the same not-found as an id that does not exist.
 *
 * Every test runs inside a transaction that is always rolled back: students
 * and plan_prices rows cannot be deleted afterwards (migrations 0011, 0017).
 */

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required: this suite exercises the docente portal scope against a real, migrated Postgres.");
}

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
class RolledBack extends Error {}

const DAY = 24 * 60 * 60 * 1000;
const PERIOD = "018f2b5c-8200-7000-8000-000000000001";
const COURSE = "018f2b5c-8200-7000-8000-000000000002";
const PLAN = "018f2b5c-8200-7000-8000-000000000003";
const PRICE = "018f2b5c-8200-7000-8000-000000000004";
const A_RUNNING = "018f2b5c-8200-7000-8000-000000000011";
const A_FINISHED = "018f2b5c-8200-7000-8000-000000000012";
const A_CLOSED = "018f2b5c-8200-7000-8000-000000000013";
const A_DRAFT = "018f2b5c-8200-7000-8000-000000000014";
const A_RETIRED = "018f2b5c-8200-7000-8000-000000000015";
const B_RUNNING = "018f2b5c-8200-7000-8000-000000000016";
const NOBODYS = "018f2b5c-8200-7000-8000-000000000017";
const A_ENROLLING = "018f2b5c-8200-7000-8000-000000000018";
const UNKNOWN = "018f2b5c-8200-7000-8000-0000000000ff";

const A_ACCOUNT = "usr_ooc82_a";
const B_ACCOUNT = "usr_ooc82_b";
const NO_FILE_ACCOUNT = "usr_ooc82_nofile";

const ANA: CreateTeacherDTO = {
  firstName: "Ana",
  lastName: "Docente",
  nationalIdType: "DNI",
  nationalId: "82234567",
  personalEmail: "ana.ooc82@example.com",
  phone: "+51900000082",
  nationality: "PE",
  country: "PE",
  region: "Lima",
  city: "Lima",
  addressLine: "Av. Prueba 82",
  languages: ["Lengua de prueba"],
  availability: [],
};
const BETO: CreateTeacherDTO = { ...ANA, firstName: "Beto", nationalId: "82234568", personalEmail: "beto.ooc82@example.com" };

let pool: pg.Pool;
let db: Db;

beforeAll(() => {
  pool = new Pool({ connectionString: DATABASE_URL, max: 1 });
  db = drizzle(pool, { schema, casing: "snake_case" });
});
afterAll(async () => {
  await pool.end();
});

interface Portal {
  list: ListOwnClassGroupsUseCase;
  get: GetOwnClassGroupUseCase;
  students: ListOwnClassGroupStudentsUseCase;
  summary: GetTeachingSummaryUseCase;
}

function portal(tx: Db): Portal {
  const teachers = new DrizzleTeacherRepository(tx);
  const reader = new DrizzleTeachingReader(tx, new ClassGroupRosterQuery(tx));
  const list = new ListOwnClassGroupsUseCase(teachers, reader);
  const get = new GetOwnClassGroupUseCase(teachers, reader);
  return {
    list,
    get,
    students: new ListOwnClassGroupStudentsUseCase(get, reader),
    summary: new GetTeachingSummaryUseCase(list, reader),
  };
}

function groupRow(
  id: string,
  code: string,
  teacherId: string | null,
  status: string,
  retired = false,
  module: number | null = null,
) {
  const now = Date.now();
  const dated = status !== "draft";
  return {
    id,
    courseId: COURSE,
    academicPeriodId: PERIOD,
    schedule: "",
    slots: [{ weekday: "tue" as const, startTime: "19:00", endTime: "20:30" }],
    code,
    teacherId,
    teacherName: "",
    classroomUrl: module === null ? `https://classroom.google.com/c/${code}` : null,
    classroomLinks: module === null ? {} : { [String(module)]: `https://classroom.google.com/c/${code}` },
    module,
    startsOn: dated ? new Date(now - 7 * DAY) : null,
    endsOn: dated ? new Date(now + 40 * DAY) : null,
    capacity: 20,
    seatsTaken: 2,
    students: 0,
    status,
    deletedAt: retired ? new Date(now) : null,
  };
}

function studentRow(id: string, firstName: string, lastName: string, nationalId: string) {
  return {
    id,
    firstName,
    lastName,
    nationalIdType: "DNI",
    nationalId,
    email: `${nationalId.toLowerCase()}@gmail.com`,
    phone: "+51900000000",
    birthDate: new Date("2000-01-01T00:00:00.000Z"),
    country: "PE",
    city: "Lima",
  };
}

async function seeded(fn: (tx: Db) => Promise<void>): Promise<void> {
  try {
    await db.transaction(async (raw: Tx) => {
      const tx = raw as unknown as Db;
      const now = Date.now();
      await seedLanguages(tx, ["Lengua de prueba"]);
      await tx.execute(
        sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt")
            values (${A_ACCOUNT}, 'Ana Docente', 'ooc82.a@test.local', true, 'teacher', now(), now()),
                   (${B_ACCOUNT}, 'Beto Docente', 'ooc82.b@test.local', true, 'teacher', now(), now()),
                   (${NO_FILE_ACCOUNT}, 'Sin Ficha', 'ooc82.nofile@test.local', true, 'teacher', now(), now())`,
      );
      const teachers = new DrizzleTeacherRepository(tx);
      const ana = await teachers.create(Teacher.create(ANA));
      const beto = await teachers.create(Teacher.create(BETO));
      await teachers.linkAccount(ana.id, A_ACCOUNT);
      await teachers.linkAccount(beto.id, B_ACCOUNT);

      await tx.insert(academicPeriods).values({
        id: PERIOD,
        name: "Ciclo (teaching integration)",
        startsOn: new Date(now - 30 * DAY),
        endsOn: new Date(now + 60 * DAY),
      });
      await tx.insert(courses).values({
        id: COURSE,
        name: "Curso (teaching integration)",
        language: "Lengua de prueba",
        minAge: 12,
        modules: 2,
        moduleMaterials: ["https://drive.google.com/ooc100-m1", "https://drive.google.com/ooc100-m2"],
      });
      await tx.insert(plans).values({ id: PLAN, courseId: COURSE, name: "Paquete (teaching integration)" });
      await tx.insert(planPrices).values({ id: PRICE, planId: PLAN, amountCents: 9900, validFrom: new Date(now - DAY) });
      await tx
        .insert(classGroups)
        .values([
          groupRow(A_RUNNING, "OOC82-A1", ana.id, "in_progress", false, 2),
          groupRow(A_FINISHED, "OOC82-A2", ana.id, "finished"),
          groupRow(A_CLOSED, "OOC82-A3", ana.id, "closed"),
          groupRow(A_DRAFT, "OOC82-A4", ana.id, "draft"),
          groupRow(A_RETIRED, "OOC82-A5", ana.id, "enrolling", true),
          groupRow(B_RUNNING, "OOC82-B1", beto.id, "in_progress"),
          groupRow(NOBODYS, "OOC82-N1", null, "enrolling"),
          groupRow(A_ENROLLING, "OOC82-A6", ana.id, "enrolling"),
        ]);
      await seedModuleRuns(tx);

      const ZAPATA = "018f2b5c-8200-7000-8000-000000000021";
      const RESERVED = "018f2b5c-8200-7000-8000-000000000022";
      const BETOS = "018f2b5c-8200-7000-8000-000000000023";
      await tx
        .insert(students)
        .values([
          studentRow(ZAPATA, "Lucía", "Zapata", "OOC82-STUDENT-1"),
          studentRow(RESERVED, "Rosa", "Reservada", "OOC82-STUDENT-2"),
          studentRow(BETOS, "Marco", "DeBeto", "OOC82-STUDENT-3"),
        ]);
      await tx.insert(enrollments).values([
        { studentId: ZAPATA, classGroupId: A_RUNNING, planPriceId: PRICE, seatStatus: "confirmed" },
        { studentId: RESERVED, classGroupId: A_RUNNING, planPriceId: PRICE, seatStatus: "reserved" },
        { studentId: BETOS, classGroupId: B_RUNNING, planPriceId: PRICE, seatStatus: "confirmed" },
      ]);

      await fn(tx);
      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
}

describe("docente portal scope (OOC-82)", () => {
  it("lists exactly the teacher's own class groups still in the portal", async () => {
    await seeded(async (tx) => {
      const groups = await portal(tx).list.run({ userId: A_ACCOUNT });

      // Enrolling, closed, draft and retired are out; B's and the unallocated one were never A's.
      expect(groups.map((group) => group.id).sort()).toEqual([A_RUNNING, A_FINISHED].sort());
      expect(groups.every((group) => group.courseName === "Curso (teaching integration)")).toBe(true);
      // The run's confirmed seats: Zapata is confirmed, Reservada only reserved.
      expect(groups.find((group) => group.id === A_RUNNING)?.students).toBe(1);
      expect(groups.find((group) => group.id === A_FINISHED)?.students).toBe(0);
    });
  });

  it("answers not-found when teacher A asks for teacher B's class group by its id", async () => {
    await seeded(async (tx) => {
      const { get } = portal(tx);

      await expect(get.run({ userId: A_ACCOUNT, classGroupId: B_RUNNING })).rejects.toBeInstanceOf(CatalogClassGroupNotFoundError);
      // The same answer as an id that does not exist — nothing tells the two apart.
      await expect(get.run({ userId: A_ACCOUNT, classGroupId: UNKNOWN })).rejects.toBeInstanceOf(CatalogClassGroupNotFoundError);
      await expect(get.run({ userId: B_ACCOUNT, classGroupId: B_RUNNING })).resolves.toMatchObject({ id: B_RUNNING });
    });
  });

  it("reads the own class group's Classroom link, per module (OOC-144)", async () => {
    await seeded(async (tx) => {
      const { get, list } = portal(tx);
      const link = [{ module: 2, url: "https://classroom.google.com/c/OOC82-A1" }];

      await expect(get.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING })).resolves.toMatchObject({ classroomLinks: link });
      const listed = await list.run({ userId: A_ACCOUNT });
      expect(listed.find((group) => group.id === A_RUNNING)?.classroomLinks).toEqual(link);
    });
  });

  it("reads the own module group's Meet link, and none where nobody pasted one (OOC-159)", async () => {
    await seeded(async (tx) => {
      const { get, list } = portal(tx);
      const meet = "https://meet.google.com/abc-defg-hij";
      await tx.update(schema.classGroupModules).set({ meetUrl: meet }).where(eq(schema.classGroupModules.id, A_RUNNING));

      await expect(get.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING })).resolves.toMatchObject({ meetUrl: meet });
      const listed = await list.run({ userId: A_ACCOUNT });
      expect(listed.find((group) => group.id === A_RUNNING)?.meetUrl).toBe(meet);
      await expect(get.run({ userId: B_ACCOUNT, classGroupId: B_RUNNING })).resolves.toMatchObject({ meetUrl: null });
    });
  });

  it("reads the material of the module the class group teaches (OOC-100)", async () => {
    await seeded(async (tx) => {
      const { get } = portal(tx);

      await expect(get.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING })).resolves.toMatchObject({
        module: 2,
        moduleMaterialUrl: "https://drive.google.com/ooc100-m2",
      });
      // No module set: nothing to open, not the first module's material.
      await expect(get.run({ userId: A_ACCOUNT, classGroupId: A_FINISHED })).resolves.toMatchObject({
        module: null,
        moduleMaterialUrl: null,
      });
    });
  });

  it("reads every module's material on every class group, and the database keeps a full-course one module-less (OOC-130, OOC-194)", async () => {
    await seeded(async (tx) => {
      const { get } = portal(tx);

      // The teaching side is the module run's since OOC-156; 0058's run shares the class group's id.
      await tx
        .update(classGroupModules)
        .set({ fullCourse: true, module: null })
        .where(sql`${classGroupModules.id} = ${A_FINISHED}`);
      await expect(get.run({ userId: A_ACCOUNT, classGroupId: A_FINISHED })).resolves.toMatchObject({
        module: null,
        fullCourse: true,
        moduleMaterialUrl: null,
        courseMaterialUrls: ["https://drive.google.com/ooc100-m1", "https://drive.google.com/ooc100-m2"],
      });
      // A one-module run reads every module's material too, to prepare the next ones (OOC-194).
      await expect(get.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING })).resolves.toMatchObject({
        fullCourse: false,
        module: 2,
        moduleMaterialUrl: "https://drive.google.com/ooc100-m2",
        courseMaterialUrls: ["https://drive.google.com/ooc100-m1", "https://drive.google.com/ooc100-m2"],
      });

      await expect(
        tx.update(classGroups).set({ fullCourse: true, module: 2 }).where(sql`${classGroups.id} = ${A_RUNNING}`),
      ).rejects.toThrow();
    });
  });

  it("refuses a full-course run with a module number, like the class group did", async () => {
    await seeded(async (tx) => {
      await expect(
        tx
          .update(classGroupModules)
          .set({ fullCourse: true, module: 2 })
          .where(sql`${classGroupModules.id} = ${A_RUNNING}`),
      ).rejects.toThrow();
    });
  });

  it("answers not-found when teacher A asks for teacher B's students, without reading them", async () => {
    await seeded(async (tx) => {
      const { students: roster } = portal(tx);

      await expect(roster.run({ userId: A_ACCOUNT, classGroupId: B_RUNNING })).rejects.toBeInstanceOf(
        CatalogClassGroupNotFoundError,
      );
      await expect(roster.run({ userId: B_ACCOUNT, classGroupId: B_RUNNING })).resolves.toHaveLength(1);
    });
  });

  it("reads the own roster as names only, confirmed seats only", async () => {
    await seeded(async (tx) => {
      const roster = await portal(tx).students.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });

      expect(roster).toHaveLength(1);
      expect(Object.keys(roster[0]!).sort()).toEqual(["enrollmentId", "firstName", "lastName"]);
      expect(roster[0]).toMatchObject({ firstName: "Lucía", lastName: "Zapata" });
    });
  });

  it("keeps an enrolling, closed, draft or retired class group out by URL too", async () => {
    await seeded(async (tx) => {
      const { get } = portal(tx);
      for (const id of [A_ENROLLING, A_CLOSED, A_DRAFT, A_RETIRED]) {
        await expect(get.run({ userId: A_ACCOUNT, classGroupId: id })).rejects.toBeInstanceOf(CatalogClassGroupNotFoundError);
      }
    });
  });

  it("gives a teacher account linked to no file nothing — not even the unallocated class group", async () => {
    await seeded(async (tx) => {
      const { list, get } = portal(tx);

      await expect(list.run({ userId: NO_FILE_ACCOUNT })).resolves.toEqual([]);
      await expect(get.run({ userId: NO_FILE_ACCOUNT, classGroupId: NOBODYS })).rejects.toBeInstanceOf(
        CatalogClassGroupNotFoundError,
      );
    });
  });

  it("counts the home's figures over the same scope", async () => {
    await seeded(async (tx) => {
      await expect(portal(tx).summary.run({ userId: A_ACCOUNT })).resolves.toEqual({ teaching: 1, inPortal: 2, students: 1 });
      await expect(portal(tx).summary.run({ userId: NO_FILE_ACCOUNT })).resolves.toEqual({
        teaching: 0,
        inPortal: 0,
        students: 0,
      });
    });
  });
});

describe("module runs in the docente portal (OOC-156)", () => {
  it("gives each run's teacher their own run and students, and posts the grade into the class group", async () => {
    await seeded(async (tx) => {
      const beto = (await new DrizzleTeacherRepository(tx).findByUserId(B_ACCOUNT))!;
      await tx.update(classGroupModules).set({ module: 1 }).where(sql`${classGroupModules.id} = ${A_RUNNING}`);
      const [second] = await tx
        .insert(classGroupModules)
        .values({
          classGroupId: A_RUNNING,
          module: 2,
          teacherId: beto.id,
          slots: [{ weekday: "fri", startTime: "18:00", endTime: "19:30" }],
        })
        .returning({ id: classGroupModules.id });
      const [lucia] = await tx
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(and(eq(enrollments.classGroupId, A_RUNNING), eq(enrollments.seatStatus, "confirmed")));
      await tx.update(enrollments).set({ classGroupModuleId: second!.id }).where(eq(enrollments.id, lucia!.id));

      const { list, students } = portal(tx);
      // Ana keeps her run of the class group, now with nobody in it.
      expect(await students.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING })).toEqual([]);
      // Beto sees the second run — the class group's code, the run's week and module.
      const betos = await list.run({ userId: B_ACCOUNT });
      expect(betos.find((group) => group.id === second!.id)).toMatchObject({
        classGroupId: A_RUNNING,
        code: "OOC82-A1",
        module: 2,
        slots: [{ weekday: "fri", startTime: "18:00", endTime: "19:30" }],
        moduleMaterialUrl: "https://drive.google.com/ooc100-m2",
      });
      expect(await students.run({ userId: B_ACCOUNT, classGroupId: second!.id })).toEqual([
        expect.objectContaining({ enrollmentId: lucia!.id, firstName: "Lucía" }),
      ]);
      await expect(students.run({ userId: A_ACCOUNT, classGroupId: second!.id })).rejects.toBeInstanceOf(
        CatalogClassGroupNotFoundError,
      );

      const repository = new DrizzleGradeRepository(tx);
      const reader = new DrizzleTeachingReader(tx, new ClassGroupRosterQuery(tx));
      const get = new GetOwnClassGroupUseCase(new DrizzleTeacherRepository(tx), reader);
      const record = new RecordOwnClassGroupGradesUseCase(get, reader, repository, new DrizzlePlatformSettingsRepository(tx), new DrizzleAssessmentSchemeRepository(tx));
      await expect(
        record.run({
          userId: B_ACCOUNT,
          classGroupId: second!.id,
          entries: [{ enrollmentId: lucia!.id, input: { kind: "final" as const, value: { kind: "score", score: 16 } } }],
        }),
      ).resolves.toMatchObject({ recorded: 1, finished: true });
      const [grade] = await tx.select({ classGroupId: grades.classGroupId }).from(grades).where(eq(grades.enrollmentId, lucia!.id));
      expect(grade!.classGroupId).toBe(A_RUNNING);
      const read = new ListOwnClassGroupGradesUseCase(get, reader, repository, new DrizzleAssessmentSchemeRepository(tx));
      expect((await read.run({ userId: B_ACCOUNT, classGroupId: second!.id })).grades).toHaveLength(1);
      expect((await read.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING })).grades).toEqual([]);
    });
  });
});

describe("moving students on (OOC-156, part 2)", () => {
  it("advances who passed, repeats who did not, and grades the repeat as an attempt of its own", async () => {
    await seeded(async (tx) => {
      const ana = (await new DrizzleTeacherRepository(tx).findByUserId(A_ACCOUNT))!;
      await tx.update(classGroupModules).set({ module: 1 }).where(sql`${classGroupModules.id} = ${A_RUNNING}`);
      const [second] = await tx
        .insert(classGroupModules)
        .values({ classGroupId: A_RUNNING, module: 2, teacherId: ana.id, slots: [] })
        .returning({ id: classGroupModules.id });
      const PEDRO = "018f2b5c-8200-7000-8000-000000000029";
      await tx.insert(students).values(studentRow(PEDRO, "Pedro", "Vargas", "OOC156-STUDENT-1"));
      const [pedro] = await tx
        .insert(enrollments)
        .values({ studentId: PEDRO, classGroupId: A_RUNNING, planPriceId: PRICE, seatStatus: "confirmed" })
        .returning({ id: enrollments.id });
      const [lucia] = await tx
        .select({ id: enrollments.id })
        .from(enrollments)
        .where(and(eq(enrollments.classGroupId, A_RUNNING), eq(enrollments.seatStatus, "confirmed"), sql`${enrollments.id} <> ${pedro!.id}`));

      const teachers = new DrizzleTeacherRepository(tx);
      const reader = new DrizzleTeachingReader(tx, new ClassGroupRosterQuery(tx));
      const get = new GetOwnClassGroupUseCase(teachers, reader);
      const gradeRepository = new DrizzleGradeRepository(tx);
      const settings = new DrizzlePlatformSettingsRepository(tx);
      const record = new RecordOwnClassGroupGradesUseCase(get, reader, gradeRepository, settings, new DrizzleAssessmentSchemeRepository(tx));
      const progression = new DrizzleProgressionRepository(tx);
      // Moving students on is coordination's (30/11/2026), on any run.
      const preview = new PreviewProgressionUseCase(reader, progression, settings);
      const apply = new ApplyProgressionUseCase(reader, progression, settings);
      const run = { classGroupId: A_RUNNING, classGroupModuleId: A_RUNNING };

      await record.run({
        userId: A_ACCOUNT,
        classGroupId: A_RUNNING,
        entries: [
          { enrollmentId: lucia!.id, input: { kind: "final" as const, value: { kind: "score", score: 16 } } },
          { enrollmentId: pedro!.id, input: { kind: "final" as const, value: { kind: "score", score: 10 } } },
        ],
      });

      // OOC-180: posted is not official — nobody moves until coordination confirms the register.
      const registers = new DrizzleGradeRegisterRepository(tx);
      const inReview = await preview.run(run);
      expect(inReview.seats.map((seat) => seat.verdict)).toEqual(["not_official", "not_official"]);
      await new SubmitOwnGradeRegisterUseCase(get, registers).run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });
      await new ConfirmGradeRegisterUseCase(reader, registers, settings).run({
        actorId: A_ACCOUNT,
        classGroupId: A_RUNNING,
        classGroupModuleId: A_RUNNING,
      });

      const before = await preview.run(run);
      expect(before.next).toEqual({ id: second!.id, module: 2 });
      expect(before.seats.map((seat) => [seat.firstName, seat.verdict, seat.attempt])).toEqual([
        ["Pedro", "below_passing", 1],
        ["Lucía", "passed", 1],
      ]);
      // Never below the pass mark without a reason.
      await expect(
        apply.run({ ...run, actorId: A_ACCOUNT, advance: [pedro!.id], repeat: [], reason: null }),
      ).rejects.toMatchObject({ reason: "teaching.progression_reason_required" });

      await expect(
        apply.run({ ...run, actorId: A_ACCOUNT, advance: [lucia!.id], repeat: [pedro!.id], reason: null }),
      ).resolves.toEqual({ advanced: 1, repeated: 1 });

      const seats = await tx
        .select({ id: enrollments.id, run: enrollments.classGroupModuleId, attempt: enrollments.moduleAttempt })
        .from(enrollments)
        .where(sql`${enrollments.id} in (${lucia!.id}, ${pedro!.id})`);
      expect(new Map(seats.map((seat) => [seat.id, [seat.run ?? A_RUNNING, seat.attempt]]))).toEqual(
        new Map([
          [lucia!.id, [second!.id, 1]],
          [pedro!.id, [A_RUNNING, 2]],
        ]),
      );

      // Pedro's second time through is graded on its own; his first grade stays in the history.
      await expect(
        record.run({
          userId: A_ACCOUNT,
          classGroupId: A_RUNNING,
          entries: [{ enrollmentId: pedro!.id, input: { kind: "final" as const, value: { kind: "score", score: 15 } } }],
        }),
      ).resolves.toMatchObject({ recorded: 1 });
      const posted = await tx
        .select({ score: grades.score, attempt: grades.attempt })
        .from(grades)
        .where(eq(grades.enrollmentId, pedro!.id));
      expect(posted.map((row) => [Number(row.score), row.attempt]).sort()).toEqual([
        [10, 1],
        [15, 2],
      ]);
      const counting = await gradeRepository.listForClassGroup(A_RUNNING);
      expect(counting.map((grade) => [grade.enrollmentId, grade.value])).toEqual([
        [pedro!.id, { kind: "score", score: 15 }],
      ]);
      // The repeat opened the run's second round, in its own register, not yet official.
      expect(counting[0]).toMatchObject({ registerStatus: "draft", official: false });
      const round = await registers.currentOf(A_RUNNING, 48, new Date());
      expect(round).toMatchObject({ round: 2, status: "draft", graded: 1, total: 1 });

      // A second confirmation from a stale screen moves nobody.
      await expect(
        progression.apply({
          fromRunId: A_RUNNING,
          toRunId: second!.id,
          advance: [{ enrollmentId: pedro!.id, attempt: 1 }],
          repeat: [],
          audit: {
            actorId: A_ACCOUNT,
            action: "teaching.progression_applied",
            targetId: A_RUNNING,
            metadata: { classGroupModuleId: A_RUNNING, toClassGroupModuleId: second!.id, advanced: [pedro!.id], repeated: [] },
            at: new Date(),
          },
        }),
      ).resolves.toEqual({ conflicts: [pedro!.id] });

      const [trail] = await tx
        .select({ metadata: auditLog.metadata })
        .from(auditLog)
        .where(and(eq(auditLog.action, "teaching.progression_applied"), eq(auditLog.targetId, A_RUNNING)));
      expect(trail!.metadata).toMatchObject({ advanced: [lucia!.id], repeated: [pedro!.id] });
    });
  });
});

describe("final grades (OOC-38)", () => {
  function sheet(tx: Db) {
    const teachers = new DrizzleTeacherRepository(tx);
    const reader = new DrizzleTeachingReader(tx, new ClassGroupRosterQuery(tx));
    const get = new GetOwnClassGroupUseCase(teachers, reader);
    const repository = new DrizzleGradeRepository(tx);
    return {
      roster: new ListOwnClassGroupStudentsUseCase(get, reader),
      list: new ListOwnClassGroupGradesUseCase(get, reader, repository, new DrizzleAssessmentSchemeRepository(tx)),
      record: new RecordOwnClassGroupGradesUseCase(get, reader, repository, new DrizzlePlatformSettingsRepository(tx), new DrizzleAssessmentSchemeRepository(tx)),
    };
  }

  it("posts a decimal grade once, reads it back exact, and takes the same value again as a retry", async () => {
    await seeded(async (tx) => {
      const { roster, list, record } = sheet(tx);
      const [lucia] = await roster.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });
      const entry = { enrollmentId: lucia!.enrollmentId, input: { kind: "final" as const, value: { kind: "score" as const, score: 13.75 } } };

      // Lucía is the class group's only confirmed seat: her grade completes
      // the sheet and finishes the module (OOC-102).
      await expect(record.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING, entries: [entry] })).resolves.toEqual({
        recorded: 1,
        alreadyRecorded: 0,
        finished: true,
      });
      await expect(record.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING, entries: [entry] })).resolves.toEqual({
        recorded: 0,
        alreadyRecorded: 1,
        finished: false,
      });

      const { grades: posted } = await list.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });
      expect(posted).toEqual([expect.objectContaining({ enrollmentId: lucia!.enrollmentId, value: entry.input.value, exams: null })]);

      const audits = await tx
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, "teaching.grades_recorded"), eq(auditLog.targetId, A_RUNNING)));
      expect(audits).toHaveLength(1);

      // One e-mail to the (adult) student, written with the grade — not again on the retry.
      const mails = await tx
        .select()
        .from(outbox)
        .where(eq(outbox.dedupeKey, `grade_posted:${A_RUNNING}:1:${lucia!.enrollmentId}:student`));
      expect(mails).toHaveLength(1);
      expect(mails[0]).toMatchObject({ templateKey: "grade_posted", recipient: "ooc82-student-1@gmail.com", locale: "es-PE" });
      expect(mails[0]!.vars).toMatchObject({ grade: 13.75, courseName: "Curso (teaching integration)" });
      expect(audits[0]).toMatchObject({ actorId: A_ACCOUNT, targetId: A_RUNNING });
    });
  });

  it("refuses a different grade on a posted seat and leaves the first one standing", async () => {
    await seeded(async (tx) => {
      const { roster, list, record } = sheet(tx);
      const [lucia] = await roster.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });
      const enrollmentId = lucia!.enrollmentId;
      await record.run({
        userId: A_ACCOUNT,
        classGroupId: A_RUNNING,
        entries: [{ enrollmentId, input: { kind: "final" as const, value: { kind: "score", score: 15 } } }],
      });

      await expect(
        record.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING, entries: [{ enrollmentId, input: { kind: "final" as const, value: { kind: "did_not_sit" } } }] }),
      ).rejects.toMatchObject({ status: 409, reason: "teaching.grade_already_recorded" });

      const { grades: posted } = await list.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });
      expect(posted.map((grade) => grade.value)).toEqual([{ kind: "score", score: 15 }]);
    });
  });

  it("answers not-found when teacher A posts into teacher B's class group, writing nothing", async () => {
    await seeded(async (tx) => {
      const { roster, record } = sheet(tx);
      const [marco] = await roster.run({ userId: B_ACCOUNT, classGroupId: B_RUNNING });

      await expect(
        record.run({
          userId: A_ACCOUNT,
          classGroupId: B_RUNNING,
          entries: [{ enrollmentId: marco!.enrollmentId, input: { kind: "final" as const, value: { kind: "score", score: 20 } } }],
        }),
      ).rejects.toBeInstanceOf(CatalogClassGroupNotFoundError);
      expect(await tx.select().from(grades).where(eq(grades.classGroupId, B_RUNNING))).toHaveLength(0);
    });
  });

  it("refuses a seat of another class group, even the teacher's own", async () => {
    await seeded(async (tx) => {
      const { roster, record } = sheet(tx);
      const [marco] = await roster.run({ userId: B_ACCOUNT, classGroupId: B_RUNNING });

      await expect(
        record.run({
          userId: A_ACCOUNT,
          classGroupId: A_RUNNING,
          entries: [{ enrollmentId: marco!.enrollmentId, input: { kind: "final" as const, value: { kind: "score", score: 20 } } }],
        }),
      ).rejects.toMatchObject({ status: 422, reason: "teaching.grade_unknown_enrollment" });
    });
  });
});

describe("finishing the module and correcting grades (OOC-102)", () => {
  const SUPERVISOR = "usr_ooc102_supervisor";

  function supervision(tx: Db) {
    const teachers = new DrizzleTeacherRepository(tx);
    const reader = new DrizzleTeachingReader(tx, new ClassGroupRosterQuery(tx));
    const get = new GetOwnClassGroupUseCase(teachers, reader);
    const repository = new DrizzleGradeRepository(tx);
    const settings = new DrizzlePlatformSettingsRepository(tx);
    return {
      repository,
      roster: new ListOwnClassGroupStudentsUseCase(get, reader),
      record: new RecordOwnClassGroupGradesUseCase(get, reader, repository, settings, new DrizzleAssessmentSchemeRepository(tx)),
      sheet: new ListClassGroupGradesUseCase(reader, repository, new DrizzleAssessmentSchemeRepository(tx)),
      correct: new CorrectClassGroupGradeUseCase(reader, repository, settings, new DrizzleAssessmentSchemeRepository(tx)),
    };
  }

  async function withSupervisor(tx: Db) {
    await tx.execute(
      sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt")
          values (${SUPERVISOR}, 'Lucía Supervisora', 'ooc102.sup@test.local', true, 'academic_supervisor', now(), now())`,
    );
  }

  it("moves the class group to finished, with its audit entry, when the last seat is graded", async () => {
    await seeded(async (tx) => {
      const { roster, record } = supervision(tx);
      const [lucia] = await roster.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });
      await record.run({
        userId: A_ACCOUNT,
        classGroupId: A_RUNNING,
        entries: [{ enrollmentId: lucia!.enrollmentId, input: { kind: "final" as const, value: { kind: "did_not_sit" } } }],
      });

      const [group] = await tx.select({ status: classGroups.status }).from(classGroups).where(eq(classGroups.id, A_RUNNING));
      expect(group!.status).toBe("finished");
      const moved = await tx
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, "catalog.class_group.status_changed"), eq(auditLog.targetId, A_RUNNING)));
      expect(moved).toHaveLength(1);
      expect(moved[0]).toMatchObject({
        actorId: A_ACCOUNT,
        metadata: { from: "in_progress", to: "finished", cause: "grades_completed" },
      });
    });
  });

  it("corrects a grade twice: the posted row stays, the line grows, and every reader sees the last one", async () => {
    await seeded(async (tx) => {
      await withSupervisor(tx);
      const { roster, record, sheet, correct, repository } = supervision(tx);
      const [lucia] = await roster.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });
      const enrollmentId = lucia!.enrollmentId;
      const posted = { enrollmentId, input: { kind: "final" as const, value: { kind: "score" as const, score: 11 } } };
      await record.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING, entries: [posted] });

      const first = await correct.run({
        actorId: SUPERVISOR,
        classGroupId: A_RUNNING,
        enrollmentId,
        input: { kind: "final" as const, value: { kind: "score", score: 14.5 } },
        reason: "Error de digitación",
      });
      const second = await correct.run({
        actorId: SUPERVISOR,
        classGroupId: A_RUNNING,
        enrollmentId,
        input: { kind: "final" as const, value: { kind: "did_not_sit" } },
        reason: "No rindió: la nota era de otro alumno",
      });

      // The posted grade never changed.
      const [row] = await tx.select().from(grades).where(eq(grades.enrollmentId, enrollmentId));
      expect(row).toMatchObject({ score: 11, didNotSit: false, recordedBy: A_ACCOUNT });

      // A straight line: the second replaces the first.
      const line = await tx.select().from(gradeCorrections).where(eq(gradeCorrections.gradeId, row!.id));
      expect(line.find((link) => link.id === second.correctionId)?.replacesId).toBe(first.correctionId);
      expect(line.find((link) => link.id === first.correctionId)?.replacesId).toBeNull();

      // The teacher's sheet and the supervision read the last one.
      expect(await repository.listForClassGroup(A_RUNNING)).toEqual([
        expect.objectContaining({ enrollmentId, value: { kind: "did_not_sit" }, exams: null, correctedAt: expect.any(Date) }),
      ]);
      const read = await sheet.run({ classGroupId: A_RUNNING });
      expect(read.seats[0]!.grade!.history.map((step) => [step.value, step.byName, step.reason])).toEqual([
        [{ kind: "score", score: 11 }, "Ana Docente", null],
        [{ kind: "score", score: 14.5 }, "Lucía Supervisora", "Error de digitación"],
        [{ kind: "did_not_sit" }, "Lucía Supervisora", "No rindió: la nota era de otro alumno"],
      ]);

      // The teacher's sheet resending what it posted is still a retry, not a conflict.
      await expect(record.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING, entries: [posted] })).resolves.toMatchObject({
        recorded: 0,
        alreadyRecorded: 1,
      });

      // One e-mail per correction, the audit without grades or reason.
      const mails = await tx
        .select({ templateKey: outbox.templateKey, vars: outbox.vars })
        .from(outbox)
        .where(sql`${outbox.dedupeKey} like 'grade_corrected%'`);
      expect(mails.map((mail) => mail.templateKey).sort()).toEqual(["grade_corrected", "grade_corrected_did_not_sit"]);
      const audits = await tx
        .select({ metadata: auditLog.metadata })
        .from(auditLog)
        .where(eq(auditLog.action, "teaching.grade_corrected"));
      expect(audits).toHaveLength(2);
      expect(JSON.stringify(audits)).not.toContain("digitación");
      expect(JSON.stringify(audits)).not.toContain("14.5");
    });
  });

  it("lets the database refuse a second correction replacing the same one", async () => {
    await seeded(async (tx) => {
      await withSupervisor(tx);
      const { roster, record } = supervision(tx);
      const [lucia] = await roster.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });
      await record.run({
        userId: A_ACCOUNT,
        classGroupId: A_RUNNING,
        entries: [{ enrollmentId: lucia!.enrollmentId, input: { kind: "final" as const, value: { kind: "score", score: 11 } } }],
      });
      const [row] = await tx.select({ id: grades.id }).from(grades).where(eq(grades.enrollmentId, lucia!.enrollmentId));
      const link = { gradeId: row!.id, score: 12, didNotSit: false, reason: "uno", correctedBy: SUPERVISOR };
      await tx.insert(gradeCorrections).values(link);

      // Two "first corrections" of the same grade: the partial unique index says no.
      await expect(
        (tx as unknown as { transaction: Db["transaction"] }).transaction(async (sp) => {
          await sp.insert(gradeCorrections).values({ ...link, reason: "dos" });
        }),
      ).rejects.toMatchObject({ cause: expect.objectContaining({ code: "23505" }) });

      const [current] = await tx.select().from(currentGrades).where(eq(currentGrades.gradeId, row!.id));
      expect(current).toMatchObject({ score: 12, didNotSit: false });
    });
  });
});

describe("the grade register (OOC-180)", () => {
  function flow(tx: Db) {
    const teachers = new DrizzleTeacherRepository(tx);
    const reader = new DrizzleTeachingReader(tx, new ClassGroupRosterQuery(tx));
    const get = new GetOwnClassGroupUseCase(teachers, reader);
    const grades = new DrizzleGradeRepository(tx);
    const settings = new DrizzlePlatformSettingsRepository(tx);
    const registers = new DrizzleGradeRegisterRepository(tx);
    return {
      grades,
      registers,
      roster: new ListOwnClassGroupStudentsUseCase(get, reader),
      record: new RecordOwnClassGroupGradesUseCase(get, reader, grades, settings, new DrizzleAssessmentSchemeRepository(tx)),
      edit: new EditOwnClassGroupGradeUseCase(get, reader, grades, settings, new DrizzleAssessmentSchemeRepository(tx)),
      submit: new SubmitOwnGradeRegisterUseCase(get, registers),
      returnIt: new ReturnGradeRegisterUseCase(reader, registers),
      confirm: new ConfirmGradeRegisterUseCase(reader, registers, settings),
    };
  }

  it("goes draft → in review → returned → in review → official, locking the teacher out in review", async () => {
    await seeded(async (tx) => {
      const f = flow(tx);
      const scope = { userId: A_ACCOUNT, classGroupId: A_RUNNING };
      const step = { actorId: A_ACCOUNT, classGroupId: A_RUNNING, classGroupModuleId: A_RUNNING };
      await tx.update(classGroupModules).set({ moduleEndsOn: "2026-11-20" }).where(eq(classGroupModules.id, A_RUNNING));

      // Before any grade: the round the next grade opens, with the run's deadline.
      const empty = await f.registers.currentOf(A_RUNNING, 48, new Date("2026-11-22T00:00:00Z"));
      expect(empty).toMatchObject({ registerId: null, round: 1, status: "draft", graded: 0, total: 1, overdue: false });
      expect(empty.deadlineAt?.toISOString()).toBe("2026-11-23T05:00:00.000Z");
      expect((await f.registers.currentOf(A_RUNNING, 48, new Date("2026-11-24T00:00:00Z"))).overdue).toBe(true);
      await expect(f.submit.run(scope)).rejects.toMatchObject({ reason: "teaching.grade_register_empty" });

      const [lucia] = await f.roster.run(scope);
      await f.record.run({ ...scope, entries: [{ enrollmentId: lucia!.enrollmentId, input: { kind: "final" as const, value: { kind: "score", score: 11 } } }] });
      // The teacher changes it while the register is theirs.
      await f.edit.run({ ...scope, enrollmentId: lucia!.enrollmentId, input: { kind: "final" as const, value: { kind: "score", score: 12 } } });

      await f.submit.run(scope);
      expect(await f.registers.currentOf(A_RUNNING, 48, new Date())).toMatchObject({ status: "in_review", graded: 1, total: 1 });
      await expect(
        f.edit.run({ ...scope, enrollmentId: lucia!.enrollmentId, input: { kind: "final" as const, value: { kind: "score", score: 13 } } }),
      ).rejects.toMatchObject({ reason: "teaching.grade_register_locked" });
      await expect(f.submit.run(scope)).rejects.toMatchObject({ reason: "teaching.grade_register_wrong_status" });

      await expect(f.returnIt.run({ ...step, note: "   " })).rejects.toMatchObject({
        reason: "teaching.grade_register_note_required",
      });
      await f.returnIt.run({ ...step, note: "Revisa la nota de Lucía" });
      const returned = await f.registers.currentOf(A_RUNNING, 48, new Date());
      expect(returned).toMatchObject({ status: "returned", returnNote: "Revisa la nota de Lucía" });

      const { editId } = await f.edit.run({ ...scope, enrollmentId: lucia!.enrollmentId, input: { kind: "final" as const, value: { kind: "score", score: 15 } } });
      await f.submit.run(scope);
      await f.confirm.run(step);

      const official = await f.registers.currentOf(A_RUNNING, 48, new Date());
      expect(official.status).toBe("official");
      expect(official.steps.map((entry) => entry.kind)).toEqual(["submitted", "returned", "submitted", "confirmed"]);
      expect(official.steps[0]!.byName).not.toBeNull();

      const [grade] = await f.grades.listWithHistory(A_RUNNING);
      expect(grade).toMatchObject({ value: { kind: "score", score: 15 }, official: true, changedBy: "teacher" });
      expect(grade!.history.map((entry) => entry.kind)).toEqual(["posted", "teacher_edit", "teacher_edit"]);

      const mails = await tx
        .select({ templateKey: outbox.templateKey, dedupeKey: outbox.dedupeKey })
        .from(outbox)
        .where(sql`${outbox.templateKey} in ('grade_updated', 'grade_official')`);
      expect(mails.map((mail) => mail.templateKey).sort()).toEqual(["grade_official", "grade_updated", "grade_updated"]);
      expect(mails.some((mail) => mail.dedupeKey === `grade_updated:${editId}:student`)).toBe(true);

      const audits = await tx
        .select({ action: auditLog.action })
        .from(auditLog)
        .where(sql`${auditLog.action} like 'teaching.grade_register_%' or ${auditLog.action} = 'teaching.grade_edited'`);
      expect(audits.map((entry) => entry.action).sort()).toEqual([
        "teaching.grade_edited",
        "teaching.grade_edited",
        "teaching.grade_register_confirmed",
        "teaching.grade_register_returned",
        "teaching.grade_register_submitted",
        "teaching.grade_register_submitted",
      ]);

      // Official is the supervision's to correct, never the teacher's.
      await expect(
        f.edit.run({ ...scope, enrollmentId: lucia!.enrollmentId, input: { kind: "final" as const, value: { kind: "score", score: 16 } } }),
      ).rejects.toMatchObject({ reason: "teaching.grade_register_locked" });
    });
  });

  it("refuses sending a round with a seat still ungraded, and lists it for coordination", async () => {
    await seeded(async (tx) => {
      const f = flow(tx);
      const scope = { userId: A_ACCOUNT, classGroupId: A_RUNNING };
      const PEDRO = "018f2b5c-8200-7000-8000-000000000039";
      await tx.insert(students).values(studentRow(PEDRO, "Pedro", "Vargas", "OOC180-STUDENT-1"));
      await tx.insert(enrollments).values({ studentId: PEDRO, classGroupId: A_RUNNING, planPriceId: PRICE, seatStatus: "confirmed" });
      const [first] = await f.roster.run(scope);
      await f.record.run({ ...scope, entries: [{ enrollmentId: first!.enrollmentId, input: { kind: "final" as const, value: { kind: "did_not_sit" } } }] });

      await expect(f.submit.run(scope)).rejects.toMatchObject({ reason: "teaching.grade_register_incomplete" });
      await expect(
        f.confirm.run({ actorId: A_ACCOUNT, classGroupId: A_RUNNING, classGroupModuleId: A_RUNNING }),
      ).rejects.toMatchObject({ reason: "teaching.grade_register_incomplete" });

      const rows = await f.registers.list(
        { academicPeriodId: null, teacherId: null, module: null, status: "draft", overdueOnly: false },
        48,
        new Date(),
      );
      const mine = rows.find((row) => row.classGroupModuleId === A_RUNNING);
      expect(mine).toMatchObject({ graded: 1, total: 2, status: "draft" });
      expect(mine?.teacherName).toBeTruthy();
    });
  });
});

describe("grades by exam (OOC-181)", () => {
  const SUPERVISOR = "usr_ooc181_supervisor";
  const ADULTS_TOP = { speaking_1: 3, reading_1: 7, reading_2: 7, writing: 3, fwe: 80, foe: 4 };

  async function adultsCourse(tx: Db, intensive = false) {
    const [adults] = await tx.select().from(assessmentSchemes).where(eq(assessmentSchemes.key, "adults"));
    await tx.update(courses).set({ assessmentSchemeId: adults!.id, intensive }).where(eq(courses.id, COURSE));
    await tx.execute(
      sql`insert into "user" ("id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt")
          values (${SUPERVISOR}, 'Sara Supervisora', 'ooc181.sup@test.local', true, 'academic_supervisor', now(), now())`,
    );
    const teachers = new DrizzleTeacherRepository(tx);
    const reader = new DrizzleTeachingReader(tx, new ClassGroupRosterQuery(tx));
    const get = new GetOwnClassGroupUseCase(teachers, reader);
    const repository = new DrizzleGradeRepository(tx);
    const settings = new DrizzlePlatformSettingsRepository(tx);
    const assessments = new DrizzleAssessmentSchemeRepository(tx);
    return {
      adults: adults!,
      roster: new ListOwnClassGroupStudentsUseCase(get, reader),
      record: new RecordOwnClassGroupGradesUseCase(get, reader, repository, settings, assessments),
      list: new ListOwnClassGroupGradesUseCase(get, reader, repository, assessments),
      edit: new EditOwnClassGroupGradeUseCase(get, reader, repository, settings, assessments),
      sheet: new ListClassGroupGradesUseCase(reader, repository, assessments),
      correct: new CorrectClassGroupGradeUseCase(reader, repository, settings, assessments),
      courses: new DrizzleCourseRepository(tx),
    };
  }

  it("reads the two seeded schemes, each summing to 20", async () => {
    await seeded(async (tx) => {
      const schemes = await new DrizzleAssessmentSchemeRepository(tx).list();
      expect(schemes.map((scheme) => scheme.key).sort()).toEqual(["adults", "kids"]);
      for (const scheme of schemes) {
        expect(computeExamGrade(scheme, false, Object.fromEntries(scheme.exams.map((exam) => [exam.key, exam.maxInput]))).value).toEqual({
          kind: "score",
          score: 20,
        });
      }
    });
  });

  it("posts by exam, retries, edits and corrects — the view reads the last change's exams and the frozen scheme", async () => {
    await seeded(async (tx) => {
      const f = await adultsCourse(tx);
      const scope = { userId: A_ACCOUNT, classGroupId: A_RUNNING };
      const [lucia] = await f.roster.run(scope);
      const enrollmentId = lucia!.enrollmentId;
      const entry = { enrollmentId, input: { kind: "exams" as const, scores: { ...ADULTS_TOP, fwe: 30 } } };

      await expect(f.record.run({ ...scope, entries: [entry] })).resolves.toMatchObject({ recorded: 1 });
      await expect(f.record.run({ ...scope, entries: [entry] })).resolves.toMatchObject({ recorded: 0, alreadyRecorded: 1 });
      await expect(
        f.record.run({ ...scope, entries: [{ ...entry, input: { kind: "exams" as const, scores: { ...ADULTS_TOP, fwe: 21 } } }] }),
      ).rejects.toMatchObject({ status: 409 });

      const read = await f.list.run(scope);
      expect(read.assessment).toMatchObject({ scheme: { id: f.adults.id }, intensive: false });
      expect(read.grades).toEqual([
        expect.objectContaining({
          value: { kind: "score", score: 18 },
          exams: { schemeId: f.adults.id, intensive: false, scores: { ...ADULTS_TOP, fwe: 30 } },
        }),
      ]);

      await f.edit.run({ ...scope, enrollmentId, input: { kind: "exams", scores: { ...ADULTS_TOP, fwe: 61 } } });
      await f.correct.run({
        actorId: SUPERVISOR,
        classGroupId: A_RUNNING,
        enrollmentId,
        input: { kind: "exams", scores: { ...ADULTS_TOP, foe: "not_sat" } },
        reason: "El FOE no se rindió",
      });

      const sheet = await f.sheet.run({ classGroupId: A_RUNNING });
      const seat = sheet.seats.find((candidate) => candidate.enrollmentId === enrollmentId)!;
      expect(seat.grade).toMatchObject({
        value: { kind: "did_not_sit" },
        exams: { schemeId: f.adults.id, scores: { ...ADULTS_TOP, foe: "not_sat" } },
      });
      expect(seat.grade!.history.map((step) => [step.kind, step.value, step.exams?.fwe])).toEqual([
        ["posted", { kind: "score", score: 18 }, 30],
        ["teacher_edit", { kind: "score", score: 20 }, 61],
        ["correction", { kind: "did_not_sit" }, 80],
      ]);
      expect(sheet.schemes.map((scheme) => scheme.key)).toEqual(["adults"]);

      // The course's scheme is fixed now.
      expect(await f.courses.hasExamGrades(COURSE)).toBe(true);
      const [listed] = (await new ListCoursesQuery(tx).run()).filter((course) => course.id === COURSE);
      expect(listed).toMatchObject({ assessmentSchemeId: f.adults.id, intensive: false, assessmentLocked: true });
    });
  });

  it("refuses a decimal final grade on a grade with exams, in the database", async () => {
    await seeded(async (tx) => {
      const f = await adultsCourse(tx);
      const [lucia] = await f.roster.run({ userId: A_ACCOUNT, classGroupId: A_RUNNING });
      await expect(
        tx.insert(grades).values({
          enrollmentId: lucia!.enrollmentId,
          classGroupId: A_RUNNING,
          score: 13.5,
          assessmentSchemeId: f.adults.id,
          assessmentIntensive: false,
          examScores: ADULTS_TOP,
          recordedBy: A_ACCOUNT,
        }),
      ).rejects.toThrow();
    });
  });
});
