import type { AuthenticatedUser, IncidentRecord, PermissionKey, Role, SupervisionRecord } from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";

/**
 * The supervision exports (OOC-179) and the CI gate §6.5 for them: every
 * route is `supervision.export` and, on top, the permission that reads its
 * view; the rows leave as NDJSON with the row count in a header.
 */

const cookies = { [SESSION_COOKIE_NAME]: "token" };
const TEACHER = "0195f5d2-0000-7000-8000-0000000179d1";

const ROUTES = {
  supervisions: { url: "/api/v1/supervisions/export?month=2026-11", view: "supervision.view_all" },
  incidents: { url: "/api/v1/supervision/incidents/export", view: "supervision.view_all" },
  reportSends: { url: "/api/v1/supervision/reports/sends/export?month=2026-11", view: "supervision.reports" },
  risk: { url: "/api/v1/supervision/risk/export?month=2026-11", view: "supervision.metrics" },
} as const satisfies Record<string, { url: string; view: PermissionKey }>;
type Key = keyof typeof ROUTES;
const KEYS = Object.keys(ROUTES) as Key[];

const SUPERVISION: SupervisionRecord = {
  id: "0195f5d2-0000-7000-8000-0000000179a1",
  formId: "0195f5d2-0000-7000-8000-0000000179f1",
  formVersion: "2027",
  formGroups: [{ key: "A", label: "Grupo A", criteria: [{ key: "A1", label: "Puntualidad" }] }],
  supervisorUserId: "s1",
  supervisorName: "Sofía",
  classGroupModuleId: "0195f5d2-0000-7000-8000-0000000179b1",
  classGroupId: "0195f5d2-0000-7000-8000-0000000179c1",
  classGroupCode: "A-00042",
  courseName: "Inglés",
  teacherId: TEACHER,
  teacherName: "Ana",
  module: 1,
  fullCourse: false,
  slots: [],
  sessionDate: "2026-11-20",
  sessionNumber: 3,
  studentsConnected: 12,
  classroomCount: 1,
  deviceIssues: [],
  arrival: "on_time",
  requiresFollowUp: false,
  positiveNotes: "Buena clase.",
  improvementNotes: null,
  scores: { A1: 5 },
  createdAt: new Date("2026-11-20T20:00:00.000Z"),
  updatedAt: new Date("2026-11-20T20:00:00.000Z"),
} as SupervisionRecord;

const INCIDENT: IncidentRecord = {
  id: "0195f5d2-0000-7000-8000-0000000179e1",
  incidentDate: "2026-11-21",
  teacherId: TEACHER,
  teacherName: "Ana",
  typeId: "0195f5d2-0000-7000-8000-000000017901",
  typeName: "Otro",
  points: 2,
  grave: false,
  description: "No respondió.",
  recordedByUserId: "s1",
  recordedByName: "Sofía",
  createdAt: new Date("2026-11-21T20:00:00.000Z"),
  updatedAt: new Date("2026-11-21T20:00:00.000Z"),
};

async function* batches<T>(rows: T[]): AsyncGenerator<T[]> {
  if (rows.length > 0) yield rows;
}

describe("the supervision export routes", () => {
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

  function signInWith(permissions: PermissionKey[]): void {
    const user = { id: "u1", email: "x@example.com", name: "X", role: "custom", profileId: "p1", twoFactorEnabled: true };
    vi.spyOn(container.identity.currentSession, "resolve").mockResolvedValue(user as AuthenticatedUser);
    vi.spyOn(container.identity.staffAccess, "permissionsOf").mockReturnValue(new Set<PermissionKey>([...permissions, "account.self"]));
  }

  function stub() {
    const uc = container.useCases.supervision.exports;
    return {
      supervisions: vi.spyOn(uc.supervisions, "run").mockResolvedValue({ rowCount: 1, batches: batches([SUPERVISION]) }),
      incidents: vi.spyOn(uc.incidents, "run").mockResolvedValue({ rowCount: 1, batches: batches([INCIDENT]) }),
      reportSends: vi.spyOn(uc.reportSends, "run").mockResolvedValue({
        rowCount: 1,
        batches: batches([
          {
            reportId: "r1",
            teacherId: TEACHER,
            teacherName: "Ana",
            version: 2,
            attempt: 1,
            sentAt: new Date("2026-12-02T15:00:00.000Z"),
            sentByName: "Sofía",
            delivery: "delivered" as const,
          },
        ]),
      }),
      risk: vi.spyOn(uc.risk, "run").mockResolvedValue({
        view: { month: "2026-11", closed: null, lateRecords: 0, levelCounts: { standout: 0, none: 0, low: 0, medium: 0, high: 0 }, rows: [] },
        rowCount: 0,
        batches: batches([]),
      }),
    };
  }

  const get = (key: Key) => app.inject({ method: "GET", url: ROUTES[key].url, cookies });

  it.each(KEYS)("refuses %s without a session", async (key) => {
    expect((await app.inject({ method: "GET", url: ROUTES[key].url })).statusCode).toBe(401);
  });

  it.each<Role>(["analyst", "billing", "sales", "support", "enrollment_supervisor", "academic_assistant", "teacher", "student"])(
    "refuses %s every export",
    async (role) => {
      signIn(role);
      const spies = stub();
      for (const key of KEYS) expect((await get(key)).statusCode, key).toBe(403);
      for (const spy of Object.values(spies)) expect(spy).not.toHaveBeenCalled();
    },
  );

  it.each(KEYS)("refuses %s to a cargo with the export but without the view's permission", async (key) => {
    const others = KEYS.filter((other) => ROUTES[other].view !== ROUTES[key].view).map((other) => ROUTES[other].view);
    signInWith(["supervision.export", ...others]);
    const spies = stub();
    const response = await get(key);
    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ reason: "supervision.export_view_forbidden" });
    expect(spies[key]).not.toHaveBeenCalled();
  });

  it("refuses a cargo that reads every view but cannot export", async () => {
    signInWith(["supervision.view_all", "supervision.reports", "supervision.metrics"]);
    stub();
    for (const key of KEYS) expect((await get(key)).statusCode, key).toBe(403);
  });

  it("streams each view to coordination as NDJSON, with the filters and the session as actor", async () => {
    signIn("academic_supervisor");
    const spies = stub();

    const history = await get("supervisions");
    expect(history.statusCode).toBe(200);
    expect(history.headers["content-type"]).toContain("application/x-ndjson");
    expect(history.headers["x-row-count"]).toBe("1");
    const [line] = history.body.trim().split("\n");
    expect(JSON.parse(line!)).toMatchObject({
      sessionDate: "2026-11-20",
      teacherName: "Ana",
      criteria: [{ key: "A1", label: "Puntualidad" }],
      scores: { A1: 5 },
      positiveNotes: "Buena clase.",
    });
    expect(spies.supervisions).toHaveBeenCalledWith({ actorId: "u1", filters: { month: "2026-11" } });

    const incidents = await app.inject({ method: "GET", url: `${ROUTES.incidents.url}?teacherId=${TEACHER}`, cookies });
    expect(JSON.parse(incidents.body.trim())).toMatchObject({ typeName: "Otro", points: 2, description: "No respondió." });
    expect(spies.incidents).toHaveBeenCalledWith({ actorId: "u1", filters: { teacherId: TEACHER } });

    const sends = await get("reportSends");
    const send = JSON.parse(sends.body.trim());
    expect(send).toMatchObject({ teacherName: "Ana", version: 2, delivery: "delivered" });
    expect(send).not.toHaveProperty("recipient");
    expect(spies.reportSends).toHaveBeenCalledWith({ actorId: "u1", month: "2026-11" });

    const risk = await get("risk");
    expect(risk.statusCode).toBe(200);
    expect(risk.headers["x-row-count"]).toBe("0");
    expect(spies.risk).toHaveBeenCalledWith({ actorId: "u1", month: "2026-11" });
  });

  it("refuses a month that is not one", async () => {
    signIn("admin");
    stub();
    expect((await app.inject({ method: "GET", url: "/api/v1/supervision/reports/sends/export?month=2026-13", cookies })).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", url: "/api/v1/supervision/reports/sends/export", cookies })).statusCode).toBe(400);
  });
});
