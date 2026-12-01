import {
  SupervisionIncidentTypeNameTakenError,
  type AuthenticatedUser,
  type IncidentRecord,
  type PermissionKey,
  type Role,
} from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";

/**
 * Supervision incident routes (OOC-173) and the CI gate §6.5 for them:
 * recording and one's own are `supervision.record_own`, everyone's list is
 * `supervision.view_all`, editing the types is `supervision.configure`; the
 * widening over someone else's incident is read from the session.
 */

const ID = "0195f5d2-0000-7000-8000-0000000173e1";
const TYPE = "0195f5d2-0000-7000-8000-0000000173f1";
const TEACHER = "0195f5d2-0000-7000-8000-0000000173d1";
const cookies = { [SESSION_COOKIE_NAME]: "token" };
const BODY = { incidentDate: "2026-11-30", teacherId: TEACHER, typeId: TYPE, description: "No respondió." };
const TYPE_BODY = { name: "Otro", points: 2, grave: false, position: 8 };
const SUMMARY = { total: 0, points: 0, grave: 0, byTeacher: [], byType: [] };

const RECORD: IncidentRecord = {
  ...BODY,
  id: ID,
  recordedByUserId: "u1",
  recordedByName: "X",
  teacherName: "Ana",
  typeName: "Otro",
  points: 2,
  grave: false,
  createdAt: new Date("2026-11-30T20:00:00.000Z"),
  updatedAt: new Date("2026-11-30T20:00:00.000Z"),
};

const OWN = [
  { method: "GET" as const, url: "/api/v1/supervision/incident-types" },
  { method: "POST" as const, url: "/api/v1/supervision/incidents", payload: BODY },
  { method: "GET" as const, url: "/api/v1/supervision/incidents/mine" },
  { method: "GET" as const, url: `/api/v1/supervision/incidents/${ID}` },
  { method: "PUT" as const, url: `/api/v1/supervision/incidents/${ID}`, payload: BODY },
  { method: "DELETE" as const, url: `/api/v1/supervision/incidents/${ID}` },
];
const ALL = [{ method: "GET" as const, url: "/api/v1/supervision/incidents" }];
const CONFIGURE = [
  { method: "POST" as const, url: "/api/v1/supervision/incident-types", payload: TYPE_BODY },
  { method: "PUT" as const, url: `/api/v1/supervision/incident-types/${TYPE}`, payload: TYPE_BODY },
  { method: "DELETE" as const, url: `/api/v1/supervision/incident-types/${TYPE}` },
];

type Route = { method: "GET" | "POST" | "PUT" | "DELETE"; url: string; payload?: unknown };

describe("the supervision incident routes", () => {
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

  const send = (route: Route) =>
    app.inject({ method: route.method, url: route.url, cookies, ...(route.payload ? { payload: route.payload as object } : {}) });

  function stub() {
    const uc = container.useCases.supervision.incidents;
    return {
      types: vi.spyOn(uc.types, "run").mockResolvedValue([{ id: TYPE, ...TYPE_BODY }]),
      createType: vi.spyOn(uc.createType, "run").mockResolvedValue({ id: TYPE }),
      updateType: vi.spyOn(uc.updateType, "run").mockResolvedValue(),
      retireType: vi.spyOn(uc.retireType, "run").mockResolvedValue(),
      record: vi.spyOn(uc.record, "run").mockResolvedValue({ id: ID }),
      get: vi.spyOn(uc.get, "run").mockResolvedValue(RECORD),
      correct: vi.spyOn(uc.correct, "run").mockResolvedValue(),
      retire: vi.spyOn(uc.retire, "run").mockResolvedValue(),
      list: vi.spyOn(uc.list, "run").mockResolvedValue({ items: [RECORD], total: 1, summary: SUMMARY }),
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

  it("lets a Supervisora work her own incidents, and nothing else", async () => {
    signInSupervisora();
    const spies = stub();
    expect((await send(OWN[1]!)).statusCode).toBe(201);
    expect(spies.record).toHaveBeenCalledWith({ actorId: "u1", fields: BODY });
    const mine = await send(OWN[2]!);
    expect(mine.json()).toMatchObject({ items: [{ id: ID, points: 2, grave: false }], total: 1, page: 1, pageSize: 50, summary: SUMMARY });
    expect(spies.list).toHaveBeenCalledWith({ recordedByUserId: "u1", page: 1, pageSize: 50 });
    expect((await send(OWN[3]!)).json()).toMatchObject({ id: ID, canEdit: true });
    expect(spies.get).toHaveBeenCalledWith({ id: ID, actorId: "u1", canViewAll: false });
    expect((await send(OWN[4]!)).statusCode).toBe(204);
    expect(spies.correct).toHaveBeenCalledWith({ id: ID, actorId: "u1", canEditAll: false, fields: BODY });
    expect((await send(OWN[5]!)).statusCode).toBe(204);
    expect(spies.retire).toHaveBeenCalledWith({ id: ID, actorId: "u1", canEditAll: false });
    for (const route of [...ALL, ...CONFIGURE]) expect((await send(route)).statusCode, route.url).toBe(403);
  });

  it("widens for coordination and filters everyone's list", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    await send(OWN[3]!);
    expect(spies.get).toHaveBeenCalledWith({ id: ID, actorId: "u1", canViewAll: true });
    const all = await app.inject({
      method: "GET",
      url: `/api/v1/supervision/incidents?month=2026-11&teacherId=${TEACHER}&typeId=${TYPE}&recordedByUserId=maria&page=2`,
      cookies,
    });
    expect(all.statusCode).toBe(200);
    expect(spies.list).toHaveBeenCalledWith({
      recordedByUserId: "maria",
      month: "2026-11",
      teacherId: TEACHER,
      typeId: TYPE,
      page: 2,
      pageSize: 50,
    });
  });

  it("edits the types and maps a taken name to 409", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await send(CONFIGURE[0]!)).json()).toEqual({ id: TYPE });
    expect(spies.createType).toHaveBeenCalledWith({ actorId: "u1", fields: TYPE_BODY });
    expect((await send(CONFIGURE[1]!)).statusCode).toBe(204);
    expect(spies.updateType).toHaveBeenCalledWith({ actorId: "u1", id: TYPE, fields: TYPE_BODY });
    expect((await send(CONFIGURE[2]!)).statusCode).toBe(204);
    spies.createType.mockRejectedValue(new SupervisionIncidentTypeNameTakenError());
    const taken = await send(CONFIGURE[0]!);
    expect(taken.statusCode).toBe(409);
    expect(taken.json()).toMatchObject({ reason: "supervision.incident_type_name_taken" });
  });

  it("refuses a bad month and a day that is not on the calendar", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await app.inject({ method: "GET", url: "/api/v1/supervision/incidents?month=2026-13", cookies })).statusCode).toBe(400);
    expect((await send({ ...OWN[1]!, payload: { ...BODY, incidentDate: "2026-02-30" } })).statusCode).toBe(400);
    expect(spies.record).not.toHaveBeenCalled();
  });
});
