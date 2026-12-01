import {
  SupervisionBlocksInvalidError,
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
 * The supervisor's day (OOC-172) and the CI gate §6.5 for it: the own agenda,
 * the teacher list and retiring are `supervision.record_own`; everyone's
 * agenda is `supervision.view_all`; the time blocks are `supervision.configure`.
 */

const ID = "0195f5d2-0000-7000-8000-0000000172e1";
const TEACHER = "0195f5d2-0000-7000-8000-0000000172d1";
const cookies = { [SESSION_COOKIE_NAME]: "token" };
const EMPTY_AGENDA = { day: "2026-12-01", today: "2026-12-01", classrooms: [], blocks: [{ time: "19:00", entries: [] }] };

const OWN = [
  { method: "GET" as const, url: "/api/v1/supervision/agenda" },
  { method: "GET" as const, url: "/api/v1/supervision/teachers" },
  { method: "DELETE" as const, url: `/api/v1/supervisions/${ID}` },
];
const ALL = [{ method: "GET" as const, url: "/api/v1/supervision/agenda/all" }];
const CONFIGURE = [
  { method: "GET" as const, url: "/api/v1/supervision/settings" },
  { method: "PUT" as const, url: "/api/v1/supervision/settings", payload: { blocks: ["07:00"] } },
];

describe("the supervision agenda routes", () => {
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

  const send = (route: { method: "GET" | "PUT" | "DELETE"; url: string; payload?: unknown }) =>
    app.inject({ method: route.method, url: route.url, cookies, ...(route.payload ? { payload: route.payload as object } : {}) });

  function stub() {
    return {
      agenda: vi.spyOn(container.useCases.supervision.agenda, "run").mockResolvedValue(EMPTY_AGENDA),
      teachers: vi.spyOn(container.useCases.supervision.teachers, "run").mockResolvedValue([{ id: TEACHER, name: "Ana" }]),
      retire: vi.spyOn(container.useCases.supervision.retire, "run").mockResolvedValue(),
      blocks: vi.spyOn(container.useCases.supervision.blocks, "run").mockResolvedValue(["07:00"]),
      updateBlocks: vi.spyOn(container.useCases.supervision.updateBlocks, "run").mockResolvedValue(["07:00"]),
    };
  }

  it.each([...OWN, ...ALL, ...CONFIGURE])("refuses $method $url without a session", async (route) => {
    expect((await app.inject({ method: route.method, url: route.url })).statusCode).toBe(401);
  });

  it.each<Role>(["analyst", "billing", "sales", "support", "enrollment_supervisor", "academic_assistant", "teacher", "student"])(
    "refuses %s every route",
    async (role) => {
      signIn(role);
      for (const route of [...OWN, ...ALL, ...CONFIGURE]) {
        expect((await send(route)).statusCode, `${route.method} ${route.url}`).toBe(403);
      }
    },
  );

  it("gives a Supervisora her own agenda, the teachers and retiring, and nothing else", async () => {
    signInSupervisora();
    const spies = stub();
    expect((await send(OWN[0]!)).statusCode).toBe(200);
    expect(spies.agenda).toHaveBeenCalledWith({ supervisorUserId: "u1" });
    expect((await send(OWN[1]!)).json()).toEqual({ items: [{ id: TEACHER, name: "Ana" }] });
    expect((await send(OWN[2]!)).statusCode).toBe(204);
    expect(spies.retire).toHaveBeenCalledWith({ id: ID, actorId: "u1", canEditAll: false });
    for (const route of [...ALL, ...CONFIGURE]) expect((await send(route)).statusCode, route.url).toBe(403);
  });

  it("passes the day, and everyone's agenda as a null supervisor", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const mine = await app.inject({ method: "GET", url: "/api/v1/supervision/agenda?date=2026-11-28", cookies });
    expect(mine.statusCode).toBe(200);
    expect(spies.agenda).toHaveBeenLastCalledWith({ supervisorUserId: "u1", day: "2026-11-28" });
    const all = await app.inject({ method: "GET", url: "/api/v1/supervision/agenda/all?date=2026-11-28", cookies });
    expect(all.statusCode).toBe(200);
    expect(all.json()).toEqual(EMPTY_AGENDA);
    expect(spies.agenda).toHaveBeenLastCalledWith({ supervisorUserId: null, day: "2026-11-28" });
  });

  it.each(["2026-02-30", "ontem", "2026-13-01", "2026-1-1"])("refuses the day %s", async (date) => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await app.inject({ method: "GET", url: `/api/v1/supervision/agenda?date=${date}`, cookies });
    expect(response.statusCode).toBe(400);
    expect(spies.agenda).not.toHaveBeenCalled();
  });

  it("reads and stores the blocks, and maps a bad list to 422", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await send(CONFIGURE[0]!)).json()).toEqual({ blocks: ["07:00"] });
    expect((await send(CONFIGURE[1]!)).json()).toEqual({ blocks: ["07:00"] });
    expect(spies.updateBlocks).toHaveBeenCalledWith({ actorId: "u1", blocks: ["07:00"] });
    spies.updateBlocks.mockRejectedValue(new SupervisionBlocksInvalidError());
    const bad = await send(CONFIGURE[1]!);
    expect(bad.statusCode).toBe(422);
    expect(bad.json()).toMatchObject({ reason: "supervision.blocks_invalid" });
  });

  it("lets coordination retire anyone's", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await send(OWN[2]!)).statusCode).toBe(204);
    expect(spies.retire).toHaveBeenCalledWith({ id: ID, actorId: "u1", canEditAll: true });
  });

  it("filters the lists by month, teacher and supervisor", async () => {
    signIn("academic_supervisor");
    const list = vi.spyOn(container.useCases.supervision.list, "run").mockResolvedValue({ items: [], total: 0 });
    const all = await app.inject({
      method: "GET",
      url: `/api/v1/supervisions?month=2026-11&teacherId=${TEACHER}&supervisorUserId=maria`,
      cookies,
    });
    expect(all.statusCode).toBe(200);
    expect(list).toHaveBeenLastCalledWith({ supervisorUserId: "maria", month: "2026-11", teacherId: TEACHER, page: 1, pageSize: 50 });
    await app.inject({ method: "GET", url: "/api/v1/supervisions/mine?month=2026-12", cookies });
    expect(list).toHaveBeenLastCalledWith({ supervisorUserId: "u1", month: "2026-12", page: 1, pageSize: 50 });
    expect((await app.inject({ method: "GET", url: "/api/v1/supervisions?month=2026-13", cookies })).statusCode).toBe(400);
  });
});
