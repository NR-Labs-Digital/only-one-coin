import { Teacher, type AuthenticatedUser, type Role } from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";
import { TEST_SETTINGS } from "./fakes/platformSettings.js";

/**
 * OOC-79 over HTTP: `/me` answers the teacher file the account belongs to,
 * the invite form's teacher picker is management only (CI gate §6.5), and the
 * invite body keeps a teacher file off any other cargo. No database: the
 * session and the reads behind the handlers are stubbed.
 */

const TEACHER_ID = "018f2b5c-0000-7000-8000-000000000079";

const REFUSED: Role[] = [
  "analyst",
  "enrollment_supervisor",
  "academic_supervisor",
  "academic_assistant",
  "teacher",
  "sales",
  "support",
  "billing",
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
  const user: AuthenticatedUser = { id: "usr_79", email: "ana@example.com", name: "Ana Quispe", role, twoFactorEnabled: true };
  vi.spyOn(container.identity.currentSession, "resolve").mockResolvedValue(user);
  vi.spyOn(container.identity.userPreferenceRepository, "findPreferredLocale").mockResolvedValue(null);
  vi.spyOn(container.useCases.platform.demo.repository, "isDemoAccount").mockResolvedValue(false);
}

function teacherFile(): Teacher {
  return new Teacher({
    ...Teacher.create({
      firstName: "Ana",
      lastName: "Quispe",
      nationalIdType: "DNI",
      nationalId: "12345678",
      personalEmail: "ana@example.com",
      phone: "+51900000000",
      nationality: "IT",
      country: "PE",
      region: "Lima",
      city: "Lima",
      addressLine: "Av. Siempre Viva 123",
      languages: ["Italiano"],
      availability: [],
    }),
    id: TEACHER_ID,
    userId: "usr_79",
  });
}

describe("GET /me", () => {
  it("answers the teacher file linked to a teacher account", async () => {
    signIn("teacher");
    const lookup = vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile());

    const response = await app.inject({ method: "GET", url: "/api/v1/me", cookies: { [SESSION_COOKIE_NAME]: "token" } });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ role: "teacher", teacherId: TEACHER_ID });
    expect(lookup).toHaveBeenCalledWith("usr_79");
  });

  it("answers null for a teacher account linked to no file", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(null);

    const response = await app.inject({ method: "GET", url: "/api/v1/me", cookies: { [SESSION_COOKIE_NAME]: "token" } });

    expect(response.json()).toMatchObject({ teacherId: null });
  });

  it("does not look for a file behind another cargo", async () => {
    signIn("support");
    const lookup = vi.spyOn(container.repositories.teacher, "findByUserId");

    const response = await app.inject({ method: "GET", url: "/api/v1/me", cookies: { [SESSION_COOKIE_NAME]: "token" } });

    expect(response.json()).toMatchObject({ teacherId: null });
    expect(lookup).not.toHaveBeenCalled();
  });
});

describe("GET /teachers/:teacherId as a teacher", () => {
  const OTHER_ID = "018f2b5c-0000-7000-8000-000000000080";

  it("reads the teacher's own file", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile());
    const read = vi.spyOn(container.queries.getTeacher, "run").mockResolvedValue(null);

    await app.inject({ method: "GET", url: `/api/v1/teachers/${TEACHER_ID}`, cookies: { [SESSION_COOKIE_NAME]: "token" } });

    expect(read).toHaveBeenCalledWith(TEACHER_ID);
  });

  it("leaves the class groups out of the teacher's own file: seats and statuses are coordination's (30/11/2026)", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile());
    const detail = {
      id: TEACHER_ID,
      firstName: "Ana",
      lastName: "Docente",
      nationalIdType: "DNI",
      nationalId: "12345679",
      email: "ana@example.com",
      personalEmail: "ana@example.com",
      classroomAccount: null,
      phone: "+51900000079",
      status: "active",
      languages: ["Italiano"],
      nationality: "PE",
      country: "PE",
      region: "Lima",
      city: "Lima",
      addressLine: "Av. Siempre Viva 123",
      profileComplete: true,
      contract: null,
      contractDaysLeft: null,
      activeClassGroups: 1,
      studentCount: 12,
      joinedAt: new Date("2026-10-01T00:00:00Z"),
      availability: [],
      // Never serialized for a teacher, so a stub stands in for coordination's item.
      classGroups: [{ id: "018f2b5c-0000-7000-8000-000000000081", status: "enrolling", seatsTaken: 12, capacity: 20 }],
      contracts: [],
    } as unknown as Awaited<ReturnType<typeof container.queries.getTeacher.run>>;
    vi.spyOn(container.queries.getTeacher, "run").mockResolvedValue(detail);
    vi.spyOn(container.repositories.platformSettings, "get").mockResolvedValue(TEST_SETTINGS);

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/teachers/${TEACHER_ID}`,
      cookies: { [SESSION_COOKIE_NAME]: "token" },
    });

    expect(response.statusCode).toBe(200);
    // Nor the load counts: they count enrolling class groups and reserved seats.
    expect(response.json()).toMatchObject({ id: TEACHER_ID, classGroups: [], activeClassGroups: 0, studentCount: 0 });
  });

  it("answers 404 for another teacher's file, without reading it", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(teacherFile());
    const read = vi.spyOn(container.queries.getTeacher, "run");

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/teachers/${OTHER_ID}`,
      cookies: { [SESSION_COOKIE_NAME]: "token" },
    });

    expect(response.statusCode).toBe(404);
    expect(read).not.toHaveBeenCalled();
  });

  it("answers 404 to a teacher account linked to no file", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(null);
    const read = vi.spyOn(container.queries.getTeacher, "run");

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/teachers/${TEACHER_ID}`,
      cookies: { [SESSION_COOKIE_NAME]: "token" },
    });

    expect(response.statusCode).toBe(404);
    expect(read).not.toHaveBeenCalled();
  });
});

describe("GET /staff/invites/teacher-options", () => {
  it.each(REFUSED)("refuses %s", async (role) => {
    signIn(role);

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/staff/invites/teacher-options",
      cookies: { [SESSION_COOKIE_NAME]: "token" },
    });

    expect(response.statusCode).toBe(403);
  });

  it("lists the files that can still receive an account", async () => {
    signIn("admin");
    vi.spyOn(container.queries.listInvitableTeachers, "run").mockResolvedValue([
      { id: TEACHER_ID, firstName: "Ana", lastName: "Quispe", email: "ana@example.com" },
    ]);

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/staff/invites/teacher-options",
      cookies: { [SESSION_COOKIE_NAME]: "token" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      items: [{ id: TEACHER_ID, firstName: "Ana", lastName: "Quispe", email: "ana@example.com" }],
    });
  });
});

describe("POST /staff/invites", () => {
  it("refuses a teacher file on an invite for another cargo", async () => {
    signIn("admin");
    // Stubbed so a regression answers through the mock, never the real database.
    const create = vi.spyOn(container.useCases.staff.createInvite, "run").mockRejectedValue(new Error("not reached"));

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/staff/invites",
      cookies: { [SESSION_COOKIE_NAME]: "token" },
      payload: { firstName: "Ana", lastName: "Quispe", email: "ana@example.com", role: "support", teacherId: TEACHER_ID },
    });

    expect(response.statusCode).toBe(400);
    expect(create).not.toHaveBeenCalled();
  });

  it("passes the teacher file of a teacher invite to the usecase", async () => {
    signIn("admin");
    const create = vi.spyOn(container.useCases.staff.createInvite, "run").mockResolvedValue({
      invite: {
        id: "inv_1",
        email: "ana@example.com",
        firstName: "Ana",
        lastName: "Quispe",
        role: "teacher",
        token: "tok",
        status: "pending",
        teacherId: TEACHER_ID,
        profileId: null,
        expiresAt: new Date(),
      },
    });

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/staff/invites",
      cookies: { [SESSION_COOKIE_NAME]: "token" },
      payload: { firstName: "Ana", lastName: "Quispe", email: "ana@example.com", role: "teacher", teacherId: TEACHER_ID },
    });

    expect(response.statusCode).toBe(201);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ role: "teacher", teacherId: TEACHER_ID }));
  });
});

describe("teacher onboarding over HTTP (OOC-103)", () => {
  const cookies = { [SESSION_COOKIE_NAME]: "token" };
  const PROFILE = {
    nationalIdType: "DNI",
    nationalId: "12345678",
    phone: "+51900000000",
    nationality: "IT",
    country: "PE",
    region: "Lima",
    city: "Lima",
    addressLine: "Av. Siempre Viva 123",
    availability: [{ weekday: "tue", startTime: "19:00", endTime: "21:00" }],
  };

  function pendingFile(): Teacher {
    return new Teacher({
      ...Teacher.createPending({ firstName: "Ana", lastName: "Quispe", personalEmail: "ana@example.com", languages: ["Italiano"] }),
      id: TEACHER_ID,
      userId: "usr_79",
    });
  }

  it("tells /me the file waits for onboarding", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(pendingFile());

    const response = await app.inject({ method: "GET", url: "/api/v1/me", cookies });

    expect(response.json()).toMatchObject({ teacherId: TEACHER_ID, teacherOnboardingPending: true, isDemo: false });
  });

  it("tells /me a live demo's teacher account is a demo (OOC-221)", async () => {
    signIn("teacher");
    vi.spyOn(container.repositories.teacher, "findByUserId").mockResolvedValue(pendingFile());
    const demo = vi.spyOn(container.useCases.platform.demo.repository, "isDemoAccount").mockResolvedValue(true);

    const response = await app.inject({ method: "GET", url: "/api/v1/me", cookies });

    expect(response.json()).toMatchObject({ isDemo: true });
    expect(demo).toHaveBeenCalledWith("usr_79");
  });

  it("completes the file linked to the session, never an id from the client", async () => {
    signIn("teacher");
    const run = vi
      .spyOn(container.useCases.teacher.completeOnboarding, "run")
      .mockResolvedValue(teacherFile());

    const response = await app.inject({ method: "PUT", url: "/api/v1/teaching/onboarding", cookies, payload: PROFILE });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id: TEACHER_ID, profileComplete: true });
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ userId: "usr_79" }));
  });

  it.each(["master", "admin", "academic_supervisor", "analyst", "support"] as Role[])(
    "refuses %s — onboarding is the teacher's own",
    async (role) => {
      signIn(role);
      const run = vi.spyOn(container.useCases.teacher.completeOnboarding, "run");

      const response = await app.inject({ method: "PUT", url: "/api/v1/teaching/onboarding", cookies, payload: PROFILE });

      expect(response.statusCode).toBe(403);
      expect(run).not.toHaveBeenCalled();
    },
  );

  it("registers a pending file from name, e-mail and languages", async () => {
    signIn("admin");
    const run = vi.spyOn(container.useCases.teacher.register, "run").mockResolvedValue(pendingFile());

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teachers",
      cookies,
      payload: { onboarding: true, firstName: "Ana", lastName: "Quispe", personalEmail: "ana@example.com", languages: ["Italiano"] },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({ profileComplete: false, nationalId: null });
    expect(run).toHaveBeenCalledWith(expect.objectContaining({ onboarding: true }));
  });

  it("still names the field a full registration got wrong", async () => {
    signIn("admin");

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teachers",
      cookies,
      payload: { firstName: "Ana", lastName: "Quispe", personalEmail: "not-an-email", languages: ["Italiano"] },
    });

    expect(response.statusCode).toBe(400);
    const paths = (response.json() as { fields?: { path: string }[] }).fields?.map((field) => field.path) ?? [];
    expect(paths).toEqual(expect.arrayContaining(["personalEmail", "nationalId"]));
  });
});
