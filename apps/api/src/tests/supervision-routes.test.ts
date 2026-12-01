import {
  SupervisionAlreadyRecordedError,
  SupervisionScoresMismatchError,
  SupervisionSessionDateInFutureError,
  type AuthenticatedUser,
  type PermissionKey,
  type Role,
  type SupervisionRecord,
} from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";

/**
 * The class supervision routes (OOC-168) and the CI gate §6.5 for them:
 * recording and one's own list are `supervision.record_own`; everyone's list
 * is `supervision.view_all`; reading or correcting someone else's widens with
 * `view_all`/`edit_all`, decided from the session's permissions — never from
 * anything the screen sends.
 */

const ID = "0195f5d2-0000-7000-8000-0000000168e1";
const RUN = "0195f5d2-0000-7000-8000-0000000168b1";
const KEYS = ["A1", "A2", "A3", "B1", "B2", "B3", "C1", "D1", "D2", "D3", "D4", "E1", "E2", "E3", "E4"];

const BODY = {
  sessionDate: "2026-11-30",
  sessionNumber: 3,
  studentsConnected: 18,
  classroomCount: 2,
  deviceIssues: ["none"],
  arrival: "on_time",
  requiresFollowUp: false,
  positiveNotes: "Buena dinámica.",
  improvementNotes: null,
  scores: Object.fromEntries(KEYS.map((key) => [key, 4])),
};

const RECORD: SupervisionRecord = {
  ...(BODY as unknown as SupervisionRecord),
  id: ID,
  formId: "0195f5d2-0000-7000-8000-00000000f027",
  formVersion: "2027",
  formGroups: [],
  supervisorUserId: "u1",
  supervisorName: "María",
  classGroupModuleId: RUN,
  classGroupId: "0195f5d2-0000-7000-8000-0000000168c1",
  classGroupCode: "A-16801",
  courseName: "Inglés",
  teacherId: "0195f5d2-0000-7000-8000-0000000168d1",
  teacherName: "Ana Torres",
  module: 2,
  fullCourse: false,
  slots: [{ weekday: "mon", startTime: "19:00", endTime: "20:30" }],
  createdAt: new Date("2026-11-30T20:00:00.000Z"),
  updatedAt: new Date("2026-11-30T20:00:00.000Z"),
};

describe("the supervision routes", () => {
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
    const user: AuthenticatedUser = { id: "u1", email: "x@example.com", name: "X", role, twoFactorEnabled: true };
    vi.spyOn(container.identity.currentSession, "resolve").mockResolvedValue(user);
  }

  /** A Supervisora: a role made in Equipo with `record_own` alone. */
  function signInSupervisora(): void {
    const user = { id: "u1", email: "x@example.com", name: "X", role: "custom", profileId: "p-supervisora", twoFactorEnabled: true };
    vi.spyOn(container.identity.currentSession, "resolve").mockResolvedValue(user as AuthenticatedUser);
    vi.spyOn(container.identity.staffAccess, "permissionsOf").mockReturnValue(
      new Set<PermissionKey>(["supervision.record_own", "account.self"]),
    );
  }

  const cookies = { [SESSION_COOKIE_NAME]: "token" };

  const OWN = [
    { method: "GET" as const, url: "/api/v1/supervision/form" },
    { method: "GET" as const, url: "/api/v1/supervision/module-runs" },
    { method: "POST" as const, url: "/api/v1/supervisions", payload: { classGroupModuleId: RUN, ...BODY } },
    { method: "GET" as const, url: "/api/v1/supervisions/mine" },
    { method: "GET" as const, url: `/api/v1/supervisions/${ID}` },
    { method: "PUT" as const, url: `/api/v1/supervisions/${ID}`, payload: BODY },
  ];
  const ALL = [{ method: "GET" as const, url: "/api/v1/supervisions" }];

  const send = (route: { method: "GET" | "POST" | "PUT"; url: string; payload?: unknown }) =>
    app.inject({ method: route.method, url: route.url, cookies, ...(route.payload ? { payload: route.payload as object } : {}) });

  it.each([...OWN, ...ALL])("refuses $method $url without a session", async (route) => {
    const response = await app.inject({ method: route.method, url: route.url });
    expect(response.statusCode).toBe(401);
  });

  it.each<Role>(["billing", "sales", "support", "analyst", "enrollment_supervisor", "academic_assistant", "teacher", "student"])(
    "refuses %s every route",
    async (role) => {
      signIn(role);
      for (const route of [...OWN, ...ALL]) {
        expect((await send(route)).statusCode, `${route.method} ${route.url}`).toBe(403);
      }
    },
  );

  it("lets a Supervisora record with herself as the supervisor", async () => {
    signInSupervisora();
    const record = vi.spyOn(container.useCases.supervision.record, "run").mockResolvedValue({ id: ID });
    const response = await send(OWN[2]!);
    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ id: ID });
    expect(record).toHaveBeenCalledWith({ actorId: "u1", classGroupModuleId: RUN, fields: BODY });
  });

  it("gives a Supervisora her own list and refuses her everyone's", async () => {
    signInSupervisora();
    const list = vi.spyOn(container.useCases.supervision.list, "run").mockResolvedValue({ items: [RECORD], total: 1 });
    const mine = await send(OWN[3]!);
    expect(mine.statusCode).toBe(200);
    expect(mine.json()).toMatchObject({
      items: [{ id: ID, teacherName: "Ana Torres", sessionDate: "2026-11-30", hasWrittenFeedback: true }],
      total: 1,
      page: 1,
      pageSize: 50,
    });
    expect(list).toHaveBeenCalledWith({ supervisorUserId: "u1", page: 1, pageSize: 50 });
    expect((await send(ALL[0]!)).statusCode).toBe(403);
  });

  it("reads and corrects with the scope a Supervisora has: her own only", async () => {
    signInSupervisora();
    const get = vi.spyOn(container.useCases.supervision.get, "run").mockResolvedValue(RECORD);
    const correct = vi.spyOn(container.useCases.supervision.correct, "run").mockResolvedValue();

    const detail = await send(OWN[4]!);
    expect(detail.statusCode).toBe(200);
    expect(detail.json()).toMatchObject({ id: ID, canEdit: true, scores: BODY.scores });
    expect(get).toHaveBeenCalledWith({ id: ID, actorId: "u1", canViewAll: false });

    expect((await send(OWN[5]!)).statusCode).toBe(204);
    expect(correct).toHaveBeenCalledWith({ id: ID, actorId: "u1", canEditAll: false, fields: BODY });
  });

  it("widens reading and correcting for coordination", async () => {
    signIn("academic_supervisor");
    const get = vi.spyOn(container.useCases.supervision.get, "run").mockResolvedValue({ ...RECORD, supervisorUserId: "lucia" });
    const correct = vi.spyOn(container.useCases.supervision.correct, "run").mockResolvedValue();
    vi.spyOn(container.useCases.supervision.list, "run").mockResolvedValue({ items: [], total: 0 });

    const detail = await send(OWN[4]!);
    expect(detail.json()).toMatchObject({ canEdit: true });
    expect(get).toHaveBeenCalledWith({ id: ID, actorId: "u1", canViewAll: true });
    expect((await send(OWN[5]!)).statusCode).toBe(204);
    expect(correct).toHaveBeenCalledWith(expect.objectContaining({ canEditAll: true }));
    expect((await send(ALL[0]!)).statusCode).toBe(200);
  });

  it("answers the rule errors with their reasons", async () => {
    signIn("academic_supervisor");
    const record = vi.spyOn(container.useCases.supervision.record, "run");

    record.mockRejectedValueOnce(new SupervisionScoresMismatchError());
    const mismatch = await send(OWN[2]!);
    expect(mismatch.statusCode).toBe(422);
    expect(mismatch.json()).toMatchObject({ reason: "supervision.scores_mismatch" });

    record.mockRejectedValueOnce(new SupervisionSessionDateInFutureError());
    const future = await send(OWN[2]!);
    expect(future.statusCode).toBe(422);
    expect(future.json()).toMatchObject({ reason: "supervision.session_date_in_future" });

    record.mockRejectedValueOnce(new SupervisionAlreadyRecordedError());
    const twice = await send(OWN[2]!);
    expect(twice.statusCode).toBe(409);
    expect(twice.json()).toMatchObject({ reason: "supervision.already_recorded" });
  });

  it("refuses a body that is not the form's shape before any use case runs", async () => {
    signIn("academic_supervisor");
    const record = vi.spyOn(container.useCases.supervision.record, "run");
    const response = await send({ ...OWN[2]!, payload: { classGroupModuleId: RUN, ...BODY, arrival: "whenever" } });
    expect(response.statusCode).toBe(400);
    expect(record).not.toHaveBeenCalled();
  });
});
