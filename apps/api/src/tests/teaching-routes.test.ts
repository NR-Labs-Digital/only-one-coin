import { Teacher, type AuthenticatedUser, type Role, type TeachingClassGroup } from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";
import { DrizzleGradeRegisterRepository } from "@/infra/persistence/teaching/DrizzleGradeRegisterRepository.js";
import { DrizzleGradeRepository } from "@/infra/persistence/teaching/DrizzleGradeRepository.js";
import { DrizzleSupervisionReportRepository } from "@/infra/persistence/supervision/DrizzleSupervisionReportRepository.js";
import { TEST_SETTINGS } from "./fakes/platformSettings.js";

/**
 * The docente portal over HTTP (OOC-82). CI gate §6.5 both ways: the
 * `/teaching` routes answer 403 to every cargo but `teacher`, and a teacher
 * gets 403 from Pagos and from every coordination route. Then the anti-IDOR
 * half: the id that reaches the usecase as "who" is the session's account,
 * and a class group id swapped in the URL is a 404. No database — the session
 * and the reads behind the usecases are stubbed; the same scope against a
 * real Postgres is `Teaching.integration.test.ts`.
 */

const A_ACCOUNT = "usr_ooc82_a";
const A_TEACHER = "018f2b5c-8200-7000-8000-0000000000a1";
const B_TEACHER = "018f2b5c-8200-7000-8000-0000000000b1";
const A_GROUP = "018f2b5c-8200-7000-8000-000000000011";
const B_GROUP = "018f2b5c-8200-7000-8000-000000000016";
const ID = "018f2b5c-0000-7000-8000-000000000001";

const STAFF: Role[] = [
  "master",
  "admin",
  "analyst",
  "enrollment_supervisor",
  "academic_supervisor",
  "academic_assistant",
  "sales",
  "support",
  "billing",
];

const TEACHING_ROUTES = [
  "/api/v1/teaching/class-groups",
  `/api/v1/teaching/class-groups/${ID}`,
  `/api/v1/teaching/class-groups/${ID}/students`,
  `/api/v1/teaching/class-groups/${ID}/grades`,
  "/api/v1/teaching/summary",
  "/api/v1/teaching/grade-registers",
  "/api/v1/teaching/supervision-reports",
  `/api/v1/teaching/supervision-reports/${ID}/pdf`,
];

/** Pagos and the coordination's screens — none of it is a teacher's door. */
const NOT_A_TEACHERS: [string, string][] = [
  ["GET", "/api/v1/payments"],
  ["GET", "/api/v1/payments/review"],
  ["GET", `/api/v1/payments/${ID}/receipt`],
  ["POST", `/api/v1/payments/${ID}/approve`],
  ["POST", `/api/v1/payments/${ID}/reject`],
  ["POST", `/api/v1/payments/${ID}/reread`],
  ["GET", "/api/v1/dashboard/summary"],
  ["GET", "/api/v1/enrollments"],
  ["POST", "/api/v1/enrollments"],
  ["GET", "/api/v1/students"],
  ["GET", "/api/v1/students/search"],
  ["GET", `/api/v1/students/${ID}`],
  ["GET", "/api/v1/catalog/class-groups"],
  ["GET", `/api/v1/catalog/class-groups/${ID}`],
  ["GET", `/api/v1/catalog/class-groups/${ID}/roster`],
  ["GET", `/api/v1/catalog/class-groups/${ID}/waitlist`],
  ["PATCH", `/api/v1/catalog/class-groups/${ID}`],
  ["POST", `/api/v1/catalog/class-groups/${ID}/status`],
  // The supervision's grades (OOC-102): a teacher posts only through /teaching.
  ["GET", `/api/v1/catalog/class-groups/${ID}/grades`],
  ["POST", `/api/v1/catalog/class-groups/${ID}/grades`],
  ["POST", `/api/v1/catalog/class-groups/${ID}/grades/${ID}/correction`],
  // Coordination's progression (OOC-156): moving students on is the backoffice's, never the teacher's (30/11/2026).
  ["GET", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/progression`],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/progression`],
  ["GET", "/api/v1/catalog/courses"],
  ["GET", "/api/v1/catalog/periods"],
  ["GET", "/api/v1/teachers"],
  ["GET", "/api/v1/staff"],
  ["PATCH", "/api/v1/settings"],
];

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
});

afterAll(async () => {
  await app.close();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function signIn(role: Role): void {
  const user: AuthenticatedUser = { id: A_ACCOUNT, email: "ana@example.com", name: "Ana Docente", role, twoFactorEnabled: true };
  vi.spyOn(container.identity.currentSession, "resolve").mockResolvedValue(user);
}

function inject(method: string, url: string) {
  return app.inject({
    method: method as "GET",
    url,
    cookies: { [SESSION_COOKIE_NAME]: "token" },
    payload: method === "GET" ? undefined : {},
  });
}

function teacherFile(id: string): Teacher {
  return new Teacher({
    ...Teacher.create({
      firstName: "Ana",
      lastName: "Docente",
      nationalIdType: "DNI",
      nationalId: "82234567",
      personalEmail: "ana@example.com",
      phone: "+51900000082",
      nationality: "PE",
      country: "PE",
      region: "Lima",
      city: "Lima",
      addressLine: "Av. Prueba 82",
      languages: ["Inglés"],
      availability: [],
    }),
    id,
    userId: A_ACCOUNT,
  });
}

function group(id: string, teacherId: string): TeachingClassGroup {
  return {
    id,
    classGroupId: id,
    teacherId,
    code: "ING-01",
    courseName: "Inglés Básico",
    language: "Inglés",
    academicPeriodName: "Ciclo 2026-II",
    slots: [{ weekday: "tue", startTime: "19:00", endTime: "20:30" }],
    startsOn: new Date("2026-10-01T05:00:00.000Z"),
    endsOn: new Date("2026-11-30T05:00:00.000Z"),
    capacity: 20,
    seatsTaken: 12,
    students: 9,
    status: "in_progress",
    retired: false,
    classroomLinks: [{ module: 3, url: "https://classroom.google.com/c/ing01" }],
    meetUrl: "https://meet.google.com/abc-defg-hij",
    module: 3,
    moduleMaterialUrl: "https://drive.google.com/drive/folders/ing-m3",
    fullCourse: false,
    courseMaterialUrls: [],
  };
}

describe("teaching routes refuse every cargo but teacher", () => {
  const flat = TEACHING_ROUTES.flatMap((url) => STAFF.map((role) => [url, role] as const));

  it.each(flat)("GET %s refuses %s", async (url, role) => {
    signIn(role);
    expect((await inject("GET", url)).statusCode).toBe(403);
  });
});

describe("posting grades refuses every cargo but teacher (OOC-38)", () => {
  it.each(STAFF)("POST grades refuses %s", async (role) => {
    signIn(role);
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/teaching/class-groups/${ID}/grades`,
      cookies: { [SESSION_COOKIE_NAME]: "token" },
      payload: { entries: [{ enrollmentId: ID, grade: 15 }] },
    });
    expect(response.statusCode).toBe(403);
  });
});

describe("the teacher portal has no way to move students on (30/11/2026)", () => {
  it.each(["GET", "POST"] as const)("%s /teaching/class-groups/:id/progression does not exist", async (method) => {
    signIn("teacher");
    const response = await app.inject({
      method,
      url: `/api/v1/teaching/class-groups/${ID}/progression`,
      cookies: { [SESSION_COOKIE_NAME]: "token" },
      ...(method === "POST" ? { payload: { advance: [ID] } } : {}),
    });
    expect(response.statusCode).toBe(404);
  });
});

describe("a teacher is refused by Pagos and the coordination routes", () => {
  it.each(NOT_A_TEACHERS)("%s %s answers 403 to a teacher", async (method, url) => {
    signIn("teacher");
    expect((await inject(method, url)).statusCode).toBe(403);
  });
});

describe("the id in the URL is not proof of whose class group it is", () => {
  function asTeacherA(): void {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile(A_TEACHER));
  }

  it("asks for the teacher behind the session's account, never one from the request", async () => {
    asTeacherA();
    const lookup = vi.spyOn(container.repositories.teacher, "findByUserId");
    const list = vi.spyOn(container.repositories.teaching, "listClassGroupsOf").mockResolvedValue([group(A_GROUP, A_TEACHER)]);

    const response = await inject("GET", `/api/v1/teaching/class-groups?teacherId=${B_TEACHER}`);

    expect(response.statusCode).toBe(200);
    expect(lookup).toHaveBeenCalledWith(A_ACCOUNT);
    expect(list).toHaveBeenCalledWith(A_TEACHER);
  });

  it("answers 404 when teacher A swaps in teacher B's class group id", async () => {
    asTeacherA();
    // The read answers B's class group as it is: what refuses it has to be the
    // usecase's comparison with the session, not a filter in the SQL.
    vi.spyOn(container.repositories.teaching, "findClassGroup").mockResolvedValue(group(B_GROUP, B_TEACHER));

    const response = await inject("GET", `/api/v1/teaching/class-groups/${B_GROUP}`);

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ reason: "catalog.class_group_not_found" });
  });

  it("answers 404 for teacher B's students, without reading a single one", async () => {
    asTeacherA();
    vi.spyOn(container.repositories.teaching, "findClassGroup").mockResolvedValue(group(B_GROUP, B_TEACHER));
    const students = vi.spyOn(container.repositories.teaching, "listStudents");

    const response = await inject("GET", `/api/v1/teaching/class-groups/${B_GROUP}/students`);

    expect(response.statusCode).toBe(404);
    expect(students).not.toHaveBeenCalled();
  });

  it("answers 404 when teacher A posts grades into teacher B's class group, writing nothing (OOC-38)", async () => {
    asTeacherA();
    vi.spyOn(container.repositories.teaching, "findClassGroup").mockResolvedValue(group(B_GROUP, B_TEACHER));
    const record = vi.spyOn(DrizzleGradeRepository.prototype, "record");

    const response = await app.inject({
      method: "POST",
      url: `/api/v1/teaching/class-groups/${B_GROUP}/grades`,
      cookies: { [SESSION_COOKIE_NAME]: "token" },
      payload: { entries: [{ enrollmentId: ID, grade: 15 }] },
    });

    expect(response.statusCode).toBe(404);
    expect(record).not.toHaveBeenCalled();
  });

  it("answers 404 for teacher B's grades, without reading them (OOC-38)", async () => {
    asTeacherA();
    vi.spyOn(container.repositories.teaching, "findClassGroup").mockResolvedValue(group(B_GROUP, B_TEACHER));
    const list = vi.spyOn(DrizzleGradeRepository.prototype, "listForClassGroup");

    const response = await inject("GET", `/api/v1/teaching/class-groups/${B_GROUP}/grades`);

    expect(response.statusCode).toBe(404);
    expect(list).not.toHaveBeenCalled();
  });

  it("refuses a grade above 20 before the usecase runs (OOC-38)", async () => {
    asTeacherA();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/teaching/class-groups/${A_GROUP}/grades`,
      cookies: { [SESSION_COOKIE_NAME]: "token" },
      payload: { entries: [{ enrollmentId: ID, grade: 21 }] },
    });
    expect(response.statusCode).toBe(400);
  });

  it("serves the own class group without the teacher id", async () => {
    asTeacherA();
    vi.spyOn(container.repositories.teaching, "findClassGroup").mockResolvedValue(group(A_GROUP, A_TEACHER));

    const response = await inject("GET", `/api/v1/teaching/class-groups/${A_GROUP}`);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: A_GROUP, code: "ING-01", startsOn: "2026-10-01T05:00:00.000Z" });
    expect(response.json()).not.toHaveProperty("teacherId");
  });

  it("serves the own class group's Classroom link (OOC-98)", async () => {
    asTeacherA();
    vi.spyOn(container.repositories.teaching, "findClassGroup").mockResolvedValue(group(A_GROUP, A_TEACHER));

    const response = await inject("GET", `/api/v1/teaching/class-groups/${A_GROUP}`);

    expect(response.json()).toMatchObject({
      classroomLinks: [{ module: 3, url: "https://classroom.google.com/c/ing01" }],
      meetUrl: "https://meet.google.com/abc-defg-hij",
    });
  });

  it("serves the own class group's module and its material (OOC-100)", async () => {
    asTeacherA();
    vi.spyOn(container.repositories.teaching, "findClassGroup").mockResolvedValue(group(A_GROUP, A_TEACHER));

    const response = await inject("GET", `/api/v1/teaching/class-groups/${A_GROUP}`);

    expect(response.json()).toMatchObject({
      module: 3,
      moduleMaterialUrl: "https://drive.google.com/drive/folders/ing-m3",
      fullCourse: false,
      courseMaterialUrls: [],
    });
  });

  it("serves the own students as one name each", async () => {
    asTeacherA();
    vi.spyOn(container.repositories.teaching, "findClassGroup").mockResolvedValue(group(A_GROUP, A_TEACHER));
    vi.spyOn(container.repositories.teaching, "listStudents").mockResolvedValue([
      { enrollmentId: ID, firstName: "Lucía", lastName: "Zapata" },
    ]);

    const response = await inject("GET", `/api/v1/teaching/class-groups/${A_GROUP}/students`);

    expect(response.json()).toEqual({ items: [{ enrollmentId: ID, studentName: "Lucía Zapata" }] });
  });
});

/**
 * No active course is a state of the portal, not a refusal (OOC-101): the
 * teacher still signs in and is answered an empty list and a zeroed summary,
 * which the home reads as "No tienes cursos activos".
 */
describe("a teacher with no active class group gets an empty portal", () => {
  const EMPTY_SUMMARY = { teaching: 0, inPortal: 0, students: 0 };

  it("answers an empty list and a zeroed summary when nothing is allocated", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile(A_TEACHER));
    vi.spyOn(container.repositories.teaching, "listClassGroupsOf").mockResolvedValue([]);
    const count = vi.spyOn(container.repositories.teaching, "countStudents");

    const list = await inject("GET", "/api/v1/teaching/class-groups");
    const summary = await inject("GET", "/api/v1/teaching/summary");

    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual({ items: [] });
    expect(summary.statusCode).toBe(200);
    expect(summary.json()).toEqual(EMPTY_SUMMARY);
    expect(count).not.toHaveBeenCalled();
  });

  it("sends the run's confirmed-student count, never the seats", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile(A_TEACHER));
    vi.spyOn(container.repositories.teaching, "listClassGroupsOf").mockResolvedValue([group(A_GROUP, A_TEACHER)]);

    const [item] = (await inject("GET", "/api/v1/teaching/class-groups")).json().items;

    expect(item).toMatchObject({ id: A_GROUP, students: 9 });
    expect(item).not.toHaveProperty("seatsTaken");
    expect(item).not.toHaveProperty("capacity");
  });

  it("leaves out the class groups coordination closed or still drafts", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile(A_TEACHER));
    vi.spyOn(container.repositories.teaching, "listClassGroupsOf").mockResolvedValue([
      { ...group(A_GROUP, A_TEACHER), status: "closed" },
      { ...group(ID, A_TEACHER), status: "draft" },
    ]);

    expect((await inject("GET", "/api/v1/teaching/class-groups")).json()).toEqual({ items: [] });
    expect((await inject("GET", "/api/v1/teaching/summary")).json()).toEqual(EMPTY_SUMMARY);
  });

  it("answers the same to an account linked to no file, without a read for a null id", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(null);
    const list = vi.spyOn(container.repositories.teaching, "listClassGroupsOf");

    expect((await inject("GET", "/api/v1/teaching/class-groups")).json()).toEqual({ items: [] });
    expect((await inject("GET", "/api/v1/teaching/summary")).json()).toEqual(EMPTY_SUMMARY);
    expect(list).not.toHaveBeenCalled();
  });
});

/**
 * The teacher's list of grade registers (OOC-170) is scoped like the list of
 * class groups: the runs are the session's teacher's, and a row of another
 * teacher's run that the query underneath let through still stays out.
 */
describe("the teacher's grade registers are only their own runs' (OOC-170)", () => {
  function row(classGroupModuleId: string, teacherId: string) {
    return {
      registerId: null,
      classGroupId: classGroupModuleId,
      classGroupModuleId,
      round: 1,
      status: "draft" as const,
      moduleEndsOn: "2026-11-30",
      deadlineAt: new Date("2026-12-03T05:00:00.000Z"),
      overdue: false,
      submittedLate: false,
      graded: 3,
      total: 12,
      returnNote: null,
      steps: [],
      classGroupCode: "A-00011",
      classGroupStatus: "in_progress",
      courseName: "Inglés Básico",
      academicPeriodId: ID,
      academicPeriodName: "Ciclo 2026-II",
      module: 3,
      slots: [],
      teacherId,
      teacherName: "Ana Docente",
    };
  }

  it("asks for the session's teacher and answers only rows of their own runs", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.platformSettings, "get").mockResolvedValue(TEST_SETTINGS);
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile(A_TEACHER));
    vi.spyOn(container.repositories.teaching, "listClassGroupsOf").mockResolvedValue([group(A_GROUP, A_TEACHER)]);
    const list = vi
      .spyOn(DrizzleGradeRegisterRepository.prototype, "list")
      .mockResolvedValue([row(A_GROUP, A_TEACHER), row(B_GROUP, B_TEACHER), row(ID, A_TEACHER)]);

    const response = await inject("GET", "/api/v1/teaching/grade-registers");

    expect(response.statusCode).toBe(200);
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ teacherId: A_TEACHER }),
      TEST_SETTINGS.gradeSubmissionHours,
      expect.any(Date),
    );
    const body = response.json() as { items: { classGroupModuleId: string }[]; submissionHours: number };
    expect(body.items.map((item) => item.classGroupModuleId)).toEqual([A_GROUP]);
    expect(body.submissionHours).toBe(TEST_SETTINGS.gradeSubmissionHours);
  });

  it("answers an empty list to an account linked to no file, without reading a register", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.platformSettings, "get").mockResolvedValue(TEST_SETTINGS);
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(null);
    const list = vi.spyOn(DrizzleGradeRegisterRepository.prototype, "list");

    const response = await inject("GET", "/api/v1/teaching/grade-registers");

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], submissionHours: TEST_SETTINGS.gradeSubmissionHours });
    expect(list).not.toHaveBeenCalled();
  });
});

describe("the teacher's supervision reports are only their own sent ones (OOC-178)", () => {
  const SENT_AT = new Date("2026-11-03T14:00:00.000Z");

  it("asks for the session's teacher and answers id, month, version and sentAt only", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile(A_TEACHER));
    const sent = vi
      .spyOn(DrizzleSupervisionReportRepository.prototype, "sentReportsOf")
      .mockResolvedValue([{ id: ID, month: "2026-10", version: 2, sentAt: SENT_AT }]);

    const response = await inject("GET", "/api/v1/teaching/supervision-reports");

    expect(response.statusCode).toBe(200);
    expect(sent).toHaveBeenCalledWith(A_TEACHER);
    expect(response.json()).toEqual({ items: [{ id: ID, month: "2026-10", version: 2, sentAt: SENT_AT.toISOString() }] });
  });

  it("answers an empty list and a 404 to an account linked to no file, reading no report", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(null);
    const list = vi.spyOn(DrizzleSupervisionReportRepository.prototype, "sentReportsOf");
    const one = vi.spyOn(DrizzleSupervisionReportRepository.prototype, "sentReportOf");

    expect((await inject("GET", "/api/v1/teaching/supervision-reports")).json()).toEqual({ items: [] });
    expect((await inject("GET", `/api/v1/teaching/supervision-reports/${ID}/pdf`)).statusCode).toBe(404);
    expect(list).not.toHaveBeenCalled();
    expect(one).not.toHaveBeenCalled();
  });

  it("answers 404 for a version that is not theirs or was never sent, printing nothing", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile(A_TEACHER));
    const one = vi.spyOn(DrizzleSupervisionReportRepository.prototype, "sentReportOf").mockResolvedValue(null);
    const render = vi.spyOn(container.documents.supervisionReports, "render");

    const response = await inject("GET", `/api/v1/teaching/supervision-reports/${ID}/pdf`);

    expect(response.statusCode).toBe(404);
    expect(one).toHaveBeenCalledWith(A_TEACHER, ID);
    expect(render).not.toHaveBeenCalled();
  });
});
