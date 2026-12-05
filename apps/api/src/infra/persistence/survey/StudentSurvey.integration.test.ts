import * as schema from "@ooc/db";
import {
  academicPeriods,
  classGroupModules,
  classGroups,
  courses,
  enrollments,
  guardianPortalLinks,
  guardians,
  outbox,
  planPrices,
  plans,
  students,
  teachers,
} from "@ooc/db";
import {
  GetSurveyMetricsUseCase,
  ListPortalSurveysUseCase,
  SendSurveyInvitationsUseCase,
  StudentSurveyAlreadyAnsweredError,
  StudentSurveyNotOpenError,
  SubmitSurveyAnswerUseCase,
  UpdateSurveyRulesUseCase,
} from "@ooc/domain";
import { eq, like } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { insertPasswordlessUser } from "@/infra/auth/credentialAccount.js";
import type { Db } from "@/infra/db/client.js";
import { DrizzleStudentSurveyRepository } from "./DrizzleStudentSurveyRepository.js";

/**
 * The students' survey (OOC-165) against the real SQL: who is a candidate,
 * the account's reach (the guardian answers for the child), one answer per
 * window, the invitation and the month's numbers. Every test runs in a
 * transaction that is always rolled back.
 */

const { Pool } = pg;
const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  throw new Error("DATABASE_URL is required: this suite exercises the survey SQL against a real, migrated Postgres.");
}

const PERIOD = "018f2b5c-6500-7000-8000-000000000001";
const COURSE = "018f2b5c-6500-7000-8000-000000000002";
const PLAN = "018f2b5c-6500-7000-8000-000000000003";
const PRICE = "018f2b5c-6500-7000-8000-000000000004";
const GROUP = "018f2b5c-6500-7000-8000-000000000005";
const RUN_ENDING = "018f2b5c-6500-7000-8000-000000000006";
const RUN_NO_END = "018f2b5c-6500-7000-8000-000000000007";
const TEACHER = "018f2b5c-6500-7000-8000-000000000008";
const CHILD = "018f2b5c-6500-7000-8000-000000000009";
const ADULT = "018f2b5c-6500-7000-8000-00000000000a";
const RESERVED = "018f2b5c-6500-7000-8000-00000000000b";
const CHILD_ENR = "018f2b5c-6500-7000-8000-00000000000c";
const ADULT_ENR = "018f2b5c-6500-7000-8000-00000000000d";
const RESERVED_ENR = "018f2b5c-6500-7000-8000-00000000000e";
const NO_END_ENR = "018f2b5c-6500-7000-8000-00000000000f";

// Thursday 17/12/2026, 10:00 in Lima: the run ending on 20/12 opened yesterday at 09:00.
const NOW = () => new Date("2026-12-17T15:00:00Z");
const ANSWER = { formVersion: "2027", scores: { A1: 5, A2: 4, B1: 3, B2: 4, B3: 5, C1: 2, C2: 4, D1: 5, D2: 5, E1: 4, E2: 5 }, comment: " Bien " };

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
class RolledBack extends Error {}

let pool: pg.Pool;
let db: Db;

beforeAll(() => {
  pool = new Pool({ connectionString: DATABASE_URL, max: 2 });
  db = drizzle(pool, { schema, casing: "snake_case" });
});

afterAll(async () => {
  await pool.end();
});

async function rolledBack(fn: (tx: Tx) => Promise<void>): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await fn(tx);
      throw new RolledBack();
    });
  } catch (error) {
    if (!(error instanceof RolledBack)) throw error;
  }
}

const student = (id: string, firstName: string, nationalId: string, birthDate: string, userId: string | null) => ({
  id,
  firstName,
  lastName: "Encuesta",
  nationalIdType: "DNI" as const,
  nationalId,
  email: `survey.${nationalId}@gmail.com`,
  phone: "999999999",
  birthDate: new Date(`${birthDate}T00:00:00.000Z`),
  country: "PE",
  region: "Lima",
  city: "Lima",
  userId,
});

/** Seeds the catalog, three people and their seats; answers the child's own account, the guardian's and the adult's. */
async function seed(tx: Tx): Promise<{ childAccount: string; guardianAccount: string; adultAccount: string }> {
  await tx.update(schema.platformSettings).set({ studentSurveyEnabled: true, studentSurveyDaysBeforeEnd: 4, studentSurveyOpenHours: 48 });
  await tx.insert(academicPeriods).values({
    id: PERIOD,
    name: "Ciclo (survey integration)",
    startsOn: new Date("2026-09-01T05:00:00.000Z"),
    endsOn: new Date("2026-12-31T05:00:00.000Z"),
  });
  await tx.insert(courses).values({ id: COURSE, name: "Inglés (survey integration)", language: "Inglés", minAge: 8 });
  await tx.insert(plans).values({ id: PLAN, courseId: COURSE, name: "Paquete" });
  await tx.insert(planPrices).values({ id: PRICE, planId: PLAN, amountCents: 30000 });
  await tx.insert(teachers).values({
    id: TEACHER,
    firstName: "Ana",
    lastName: "Torres",
    email: "ana.survey@test.local",
    nationalIdType: "DNI",
    nationalId: "92165001",
    phone: "+51900000000",
    nationality: "PE",
    addressLine: "Av. Siempre Viva 1",
    city: "Lima",
    country: "PE",
  });
  await tx.insert(classGroups).values({
    id: GROUP,
    courseId: COURSE,
    academicPeriodId: PERIOD,
    schedule: "",
    code: "A-16501",
    startsOn: new Date("2026-10-01T05:00:00.000Z"),
    endsOn: new Date("2027-02-28T05:00:00.000Z"),
    capacity: 30,
    seatsTaken: 4,
    status: "in_progress",
  });
  await tx.insert(classGroupModules).values([
    { id: RUN_ENDING, classGroupId: GROUP, module: 1, teacherId: TEACHER, moduleEndsOn: "2026-12-20" },
    { id: RUN_NO_END, classGroupId: GROUP, module: 2, teacherId: TEACHER },
  ]);

  const childAccount = await insertPasswordlessUser(tx as unknown as Db, { email: "survey.child@gmail.com", name: "Hija", role: "student" });
  const guardianAccount = await insertPasswordlessUser(tx as unknown as Db, { email: "Mama.Survey@example.com", name: "Mamá", role: "student" });
  const adultAccount = await insertPasswordlessUser(tx as unknown as Db, { email: "survey.adult@gmail.com", name: "Adulto", role: "student" });
  await tx.insert(students).values([
    student(CHILD, "Hija", "SURV0001", "2014-05-01", childAccount),
    student(ADULT, "Adulto", "SURV0002", "1990-01-01", adultAccount),
    student(RESERVED, "Reservada", "SURV0003", "1990-01-01", null),
  ]);
  await tx.insert(guardians).values({
    studentId: CHILD,
    firstName: "Mamá",
    lastName: "Encuesta",
    relationship: "mother",
    nationalIdType: "DNI",
    nationalId: "SURVG001",
    email: "mama.survey@example.com",
    phone: "+51900000001",
  });
  await tx.insert(guardianPortalLinks).values({ userId: guardianAccount, studentId: CHILD });
  await tx.insert(enrollments).values([
    { id: CHILD_ENR, studentId: CHILD, classGroupId: GROUP, classGroupModuleId: RUN_ENDING, planPriceId: PRICE, seatStatus: "confirmed" },
    { id: ADULT_ENR, studentId: ADULT, classGroupId: GROUP, classGroupModuleId: RUN_ENDING, planPriceId: PRICE, seatStatus: "confirmed" },
    { id: RESERVED_ENR, studentId: RESERVED, classGroupId: GROUP, classGroupModuleId: RUN_ENDING, planPriceId: PRICE, seatStatus: "reserved" },
    { id: NO_END_ENR, studentId: ADULT, classGroupId: GROUP, classGroupModuleId: RUN_NO_END, planPriceId: PRICE, seatStatus: "confirmed" },
  ]);
  return { childAccount, guardianAccount, adultAccount };
}

describe("DrizzleStudentSurveyRepository", () => {
  it("lists the open survey of a confirmed seat only, for the profile shown", async () => {
    await rolledBack(async (tx) => {
      const { adultAccount, guardianAccount } = await seed(tx);
      const list = new ListPortalSurveysUseCase(new DrizzleStudentSurveyRepository(tx as unknown as Db), NOW);

      const adult = await list.run({ userId: adultAccount, profileId: null });
      expect(adult.form?.version).toBe("2027");
      expect(adult.surveys).toEqual([
        {
          enrollmentId: ADULT_ENR,
          courseName: "Inglés (survey integration)",
          teacherName: "Ana Torres",
          module: 1,
          fullCourse: false,
          closesAt: new Date("2026-12-18T14:00:00Z"),
          answered: false,
        },
      ]);
      // The guardian reaches the child's profile.
      expect((await list.run({ userId: guardianAccount, profileId: CHILD })).surveys.map((s) => s.enrollmentId)).toEqual([CHILD_ENR]);
    });
  });

  it("takes one answer per window, saying who answered, and refuses what the account does not reach", async () => {
    await rolledBack(async (tx) => {
      const { guardianAccount, adultAccount, childAccount } = await seed(tx);
      const repo = new DrizzleStudentSurveyRepository(tx as unknown as Db);
      const submit = new SubmitSurveyAnswerUseCase(repo, NOW);

      await submit.run({ userId: guardianAccount, enrollmentId: CHILD_ENR, ...ANSWER });
      await expect(submit.run({ userId: childAccount, enrollmentId: CHILD_ENR, ...ANSWER })).rejects.toBeInstanceOf(
        StudentSurveyAlreadyAnsweredError,
      );
      await expect(submit.run({ userId: adultAccount, enrollmentId: CHILD_ENR, ...ANSWER })).rejects.toBeInstanceOf(StudentSurveyNotOpenError);
      await expect(submit.run({ userId: adultAccount, enrollmentId: NO_END_ENR, ...ANSWER })).rejects.toBeInstanceOf(StudentSurveyNotOpenError);

      const [row] = await tx.select().from(schema.studentSurveyResponses).where(eq(schema.studentSurveyResponses.enrollmentId, CHILD_ENR));
      expect(row).toMatchObject({ respondent: "guardian", teacherId: TEACHER, module: 1, moduleEndsOn: "2026-12-20", comment: "Bien" });
      const scores = await tx.select().from(schema.studentSurveyScores).where(eq(schema.studentSurveyScores.responseId, row!.id));
      expect(scores).toHaveLength(11);

      const listed = await new ListPortalSurveysUseCase(repo, NOW).run({ userId: childAccount, profileId: null });
      expect(listed.surveys.map((s) => s.answered)).toEqual([true]);
    });
  });

  it("invites the unanswered once per window, and not while the survey is off", async () => {
    await rolledBack(async (tx) => {
      const { adultAccount } = await seed(tx);
      const repo = new DrizzleStudentSurveyRepository(tx as unknown as Db);
      await new SubmitSurveyAnswerUseCase(repo, NOW).run({ userId: adultAccount, enrollmentId: ADULT_ENR, ...ANSWER });
      const send = new SendSurveyInvitationsUseCase(repo, "https://student.example/portal/surveys");

      expect(await send.run({ locale: "es-PE", now: NOW() })).toEqual({ queued: 2 });
      expect(await send.run({ locale: "es-PE", now: NOW() })).toEqual({ queued: 0 });
      const rows = await tx
        .select({ recipient: outbox.recipient })
        .from(outbox)
        .where(like(outbox.dedupeKey, `student_survey_open:%`));
      expect(rows.map((row) => row.recipient).sort()).toEqual(["mama.survey@example.com", "survey.SURV0001@gmail.com"]);

      await new UpdateSurveyRulesUseCase(repo).run({ actorId: adultAccount, rules: { enabled: false, daysBeforeEnd: 4, openHours: 48 } });
      expect(await send.run({ locale: "es-PE", now: new Date("2026-12-17T16:00:00Z") })).toEqual({ queued: 0 });
    });
  });

  it("counts the month by the run's end day, never saying whose", async () => {
    await rolledBack(async (tx) => {
      const { adultAccount, guardianAccount } = await seed(tx);
      const repo = new DrizzleStudentSurveyRepository(tx as unknown as Db);
      const submit = new SubmitSurveyAnswerUseCase(repo, NOW);
      await submit.run({ userId: adultAccount, enrollmentId: ADULT_ENR, ...ANSWER });
      await submit.run({ userId: guardianAccount, enrollmentId: CHILD_ENR, ...ANSWER, scores: { ...ANSWER.scores, C1: 3 } });

      const view = await new GetSurveyMetricsUseCase(repo, () => new Date("2027-01-05T15:00:00Z")).run({ month: "2026-12" });
      expect(view.totals).toEqual({ responses: 2, scoreSum: 93, scoreCount: 22, highCount: 18 });
      expect(view.teachers.map((t) => [t.teacherName, t.responses])).toEqual([["Ana Torres", 2]]);
      expect(view.lowestItems[0]!.key).toBe("C1");
      // The run of module 2 has a confirmed seat and no end day.
      expect(view.runsWithoutEndDay).toBe(1);
      expect(JSON.stringify(view)).not.toContain(ADULT_ENR);
    });
  });
});
