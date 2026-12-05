import {
  SupervisionSupervisorNotEligibleError,
  type AuthenticatedUser,
  type PermissionKey,
  type Role,
} from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";

/**
 * The supervision assignment routes (OOC-169) and the CI gate §6.5 for them:
 * all three are `supervision.assign`. A Supervisora (a cargo with
 * `record_own` alone) records on her runs but never assigns.
 */

const RUN = "0195f5d2-0000-7000-8000-0000000169b1";
const cookies = { [SESSION_COOKIE_NAME]: "token" };

const ROUTES = [
  { method: "GET" as const, url: "/api/v1/supervision/supervisors" },
  { method: "GET" as const, url: "/api/v1/supervision/assignments" },
  { method: "PUT" as const, url: "/api/v1/supervision/assignments", payload: { supervisorUserId: "maria", add: [RUN], remove: [] } },
];

describe("the supervision assignment routes", () => {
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

  function signInSupervisora(): void {
    const user = { id: "u1", email: "x@example.com", name: "X", role: "custom", profileId: "p-supervisora", twoFactorEnabled: true };
    vi.spyOn(container.identity.currentSession, "resolve").mockResolvedValue(user as AuthenticatedUser);
    vi.spyOn(container.identity.staffAccess, "permissionsOf").mockReturnValue(
      new Set<PermissionKey>(["supervision.record_own", "account.self"]),
    );
  }

  const send = (route: { method: "GET" | "PUT"; url: string; payload?: unknown }) =>
    app.inject({ method: route.method, url: route.url, cookies, ...(route.payload ? { payload: route.payload as object } : {}) });

  function stubUseCases() {
    return {
      supervisors: vi.spyOn(container.useCases.supervision.assignments.supervisors, "run").mockResolvedValue([
        { userId: "maria", name: "María", email: "maria@example.com", role: "custom", profileId: "p" },
      ]),
      runs: vi.spyOn(container.useCases.supervision.assignments.runs, "run").mockResolvedValue({ items: [], total: 0, blocks: ["09:30"] }),
      change: vi
        .spyOn(container.useCases.supervision.assignments.change, "run")
        .mockResolvedValue({ added: [RUN], removed: [] }),
    };
  }

  it.each(ROUTES)("refuses $method $url without a session", async (route) => {
    expect((await app.inject({ method: route.method, url: route.url })).statusCode).toBe(401);
  });

  it.each<Role>(["analyst", "billing", "sales", "support", "enrollment_supervisor", "academic_assistant", "teacher", "student"])(
    "refuses %s every route",
    async (role) => {
      signIn(role);
      for (const route of ROUTES) expect((await send(route)).statusCode, `${route.method} ${route.url}`).toBe(403);
    },
  );

  it("refuses a Supervisora every route", async () => {
    signInSupervisora();
    for (const route of ROUTES) expect((await send(route)).statusCode, `${route.method} ${route.url}`).toBe(403);
  });

  it("lets academic_supervisor read and change, with herself as the actor", async () => {
    signIn("academic_supervisor");
    const spies = stubUseCases();
    expect((await send(ROUTES[0]!)).json()).toEqual({ items: [{ userId: "maria", name: "María", email: "maria@example.com" }] });
    const list = await app.inject({
      method: "GET",
      url: `/api/v1/supervision/assignments?page=2&unassigned=true&periodId=${RUN}&teacherId=${RUN}&block=09:30`,
      cookies,
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toMatchObject({ blocks: ["09:30"] });
    expect(spies.runs).toHaveBeenCalledWith({ page: 2, pageSize: 50, unassigned: true, periodId: RUN, teacherId: RUN, block: "09:30" });
    const badBlock = await app.inject({ method: "GET", url: "/api/v1/supervision/assignments?block=9h", cookies });
    expect(badBlock.statusCode).toBe(400);
    const put = await send(ROUTES[2]!);
    expect(put.statusCode).toBe(200);
    expect(put.json()).toEqual({ added: [RUN], removed: [] });
    expect(spies.change).toHaveBeenCalledWith({ actorId: "u1", supervisorUserId: "maria", add: [RUN], remove: [] });
  });

  it("rejects an id both added and removed", async () => {
    signIn("academic_supervisor");
    const spies = stubUseCases();
    const response = await app.inject({
      method: "PUT",
      url: "/api/v1/supervision/assignments",
      cookies,
      payload: { supervisorUserId: "maria", add: [RUN], remove: [RUN] },
    });
    expect(response.statusCode).toBe(400);
    expect(spies.change).not.toHaveBeenCalled();
  });

  it("answers 422 for a supervisor who cannot be assigned", async () => {
    signIn("academic_supervisor");
    vi.spyOn(container.useCases.supervision.assignments.change, "run").mockRejectedValue(new SupervisionSupervisorNotEligibleError());
    const response = await send(ROUTES[2]!);
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ reason: "supervision.supervisor_not_eligible" });
  });

  it("gives module-runs the session as the supervisor", async () => {
    signInSupervisora();
    const runs = vi.spyOn(container.useCases.supervision.runs, "run").mockResolvedValue([]);
    const response = await app.inject({ method: "GET", url: "/api/v1/supervision/module-runs", cookies });
    expect(response.statusCode).toBe(200);
    expect(runs).toHaveBeenCalledWith({ supervisorUserId: "u1" });
  });
});
