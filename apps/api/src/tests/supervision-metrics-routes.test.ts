import {
  SupervisionMetricsAnalysisInvalidError,
  SupervisionMetricsMonthInvalidError,
  SupervisionMetricsSettingsInvalidError,
  type AuthenticatedUser,
  type MetricsMonthView,
  type MonthAnalysisView,
  type MyMetricsView,
  type PermissionKey,
  type Role,
} from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";

/**
 * Supervision metrics routes (OOC-175) and the CI gate §6.5 for them: the
 * month, a supervisor's list, the analysis and the settings are read with
 * `supervision.metrics`; the session's own counts are `supervision.record_own`;
 * the analysis is written with `supervision.edit_all`; the settings with
 * `supervision.configure`.
 */

const cookies = { [SESSION_COOKIE_NAME]: "token" };
const LINE_ID = "0195f5d2-0000-7000-8000-0000000175a1";
const EMPTY_FIELDS = { mainMessage: null, conclusions: null, problems: null, actions: null, decisions: null };

const MONTH: MetricsMonthView = {
  month: "2026-11",
  scoreThreshold: 3,
  institutionalPercent: 10,
  current: { supervisions: 2, teachers: 2, scoreSum: 9, scoreCount: 2 },
  previous: { month: "2026-10", supervisions: 1, teachers: 1, scoreSum: 4, scoreCount: 1 },
  groups: [{ key: "A", label: "Dominio", criteria: [{ key: "A1", label: "Domina el tema", scoreSum: 9, scoreCount: 2 }] }],
  modules: [{ module: 1, fullCourse: false, count: 2 }],
  supervisors: [{ userId: "u-rosa", name: "Rosa", total: 2, withFeedback: 1 }],
  trend: { months: ["2026-10", "2026-11"], supervisors: [{ userId: "u-rosa", name: "Rosa", totals: [1, 2], withFeedback: [0, 1] }] },
  weaknesses: [{ key: "A1", label: "Domina el tema", groupKey: "A", groupLabel: "Dominio", supervisions: 1, teachers: 1, institutional: true }],
  strengths: [{ teacherId: "t-beto", teacherName: "Beto", supervisions: 1 }],
};

const LINE = {
  id: LINE_ID,
  sessionDate: "2026-11-10",
  teacherName: "Ana",
  module: 1,
  fullCourse: false,
  slots: [{ weekday: "mon" as const, startTime: "19:00", endTime: "20:30" }],
  hasFeedback: true,
};

const MINE: MyMetricsView = {
  month: "2026-11",
  total: 1,
  withFeedback: 1,
  trend: { months: ["2026-10", "2026-11"], totals: [0, 1], withFeedback: [0, 1] },
  items: [LINE],
};

const ANALYSIS: MonthAnalysisView = {
  month: "2026-11",
  ...EMPTY_FIELDS,
  mainMessage: "Mes estable.",
  updatedAt: new Date("2026-12-01T15:00:00.000Z"),
  updatedByName: "Rosa",
};

type Route = { method: "GET" | "PUT"; url: string; payload?: unknown };

const READ: Route[] = [
  { method: "GET", url: "/api/v1/supervision/metrics" },
  { method: "GET", url: "/api/v1/supervision/metrics?month=2026-11" },
  { method: "GET", url: "/api/v1/supervision/metrics/supervisors/u-rosa/supervisions?month=2026-11" },
  { method: "GET", url: "/api/v1/supervision/metrics/analysis?month=2026-11" },
  { method: "GET", url: "/api/v1/supervision/metrics/settings" },
];
const OWN: Route[] = [{ method: "GET", url: "/api/v1/supervision/metrics/mine?month=2026-11" }];
const EDIT: Route[] = [
  { method: "PUT", url: "/api/v1/supervision/metrics/analysis/2026-11", payload: { ...EMPTY_FIELDS, mainMessage: "Mes estable." } },
];
const CONFIGURE: Route[] = [{ method: "PUT", url: "/api/v1/supervision/metrics/settings", payload: { institutionalPercent: 15 } }];
const ALL = [...READ, ...OWN, ...EDIT, ...CONFIGURE];

describe("the supervision metrics routes", () => {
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
    const uc = container.useCases.supervision.metrics;
    return {
      month: vi.spyOn(uc.month, "run").mockResolvedValue(MONTH),
      supervisor: vi.spyOn(uc.supervisor, "run").mockResolvedValue([LINE]),
      mine: vi.spyOn(uc.mine, "run").mockResolvedValue(MINE),
      analysis: vi.spyOn(uc.analysis, "run").mockResolvedValue(ANALYSIS),
      updateAnalysis: vi.spyOn(uc.updateAnalysis, "run").mockResolvedValue(ANALYSIS),
      settings: vi.spyOn(uc.settings, "run").mockResolvedValue({ institutionalPercent: 10 }),
      updateSettings: vi.spyOn(uc.updateSettings, "run").mockResolvedValue({ institutionalPercent: 15 }),
    };
  }

  it.each(ALL)("refuses $method $url without a session", async (route) => {
    expect((await app.inject({ method: route.method, url: route.url })).statusCode).toBe(401);
  });

  it.each<Role>(["billing", "sales", "support", "enrollment_supervisor", "academic_assistant", "teacher", "student"])(
    "refuses %s every route",
    async (role) => {
      signIn(role);
      for (const route of ALL) {
        expect((await send(route)).statusCode, `${route.method} ${route.url}`).toBe(403);
      }
    },
  );

  it("lets the analyst read the panel and nothing else", async () => {
    signIn("analyst");
    stub();
    for (const route of READ) expect((await send(route)).statusCode, route.url).toBe(200);
    for (const route of [...OWN, ...EDIT, ...CONFIGURE]) expect((await send(route)).statusCode, route.url).toBe(403);
  });

  it("gives a Supervisora only her own counts, as the session", async () => {
    signInSupervisora();
    const spies = stub();
    const mine = await send(OWN[0]!);
    expect(mine.statusCode).toBe(200);
    expect(spies.mine).toHaveBeenCalledWith({ actorId: "u1", month: "2026-11" });
    expect(mine.json()).toEqual(MINE);
    for (const route of [...READ, ...EDIT, ...CONFIGURE]) expect((await send(route)).statusCode, route.url).toBe(403);
    expect(spies.month).not.toHaveBeenCalled();
    expect(spies.supervisor).not.toHaveBeenCalled();
  });

  it("never takes the supervisor of /mine from the client", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    await app.inject({ method: "GET", url: "/api/v1/supervision/metrics/mine?month=2026-11&userId=u-other", cookies });
    expect(spies.mine).toHaveBeenCalledWith({ actorId: "u1", month: "2026-11" });
  });

  it("reads the month as the contract, with the default month left to the use case", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(READ[0]!);
    expect(response.statusCode).toBe(200);
    expect(spies.month).toHaveBeenCalledWith({});
    expect(response.json()).toEqual(MONTH);
    await send(READ[1]!);
    expect(spies.month).toHaveBeenLastCalledWith({ month: "2026-11" });
  });

  it("maps a month after the current one to 422", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    spies.month.mockRejectedValue(new SupervisionMetricsMonthInvalidError());
    const response = await send(READ[1]!);
    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ reason: "supervision.metrics_month_invalid" });
  });

  it("refuses a month that is not YYYY-MM before the use case", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    for (const url of [
      "/api/v1/supervision/metrics?month=2026-13",
      "/api/v1/supervision/metrics/mine?month=2026-1",
      "/api/v1/supervision/metrics/analysis?month=nov",
      "/api/v1/supervision/metrics/supervisors/u-rosa/supervisions?month=2026-00",
    ]) {
      expect((await app.inject({ method: "GET", url, cookies })).statusCode, url).toBe(400);
    }
    expect((await send({ ...EDIT[0]!, url: "/api/v1/supervision/metrics/analysis/2026-13" })).statusCode).toBe(400);
    expect(spies.month).not.toHaveBeenCalled();
    expect(spies.mine).not.toHaveBeenCalled();
    expect(spies.updateAnalysis).not.toHaveBeenCalled();
  });

  it("lists a supervisor's supervisions of the month", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(READ[2]!);
    expect(response.statusCode).toBe(200);
    expect(spies.supervisor).toHaveBeenCalledWith({ supervisorUserId: "u-rosa", month: "2026-11" });
    expect(response.json()).toEqual({ items: [LINE] });
  });

  it("reads and writes the analysis with ISO dates, and maps a long text to 422", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const read = await send(READ[3]!);
    expect(read.json()).toEqual({ ...EMPTY_FIELDS, month: "2026-11", mainMessage: "Mes estable.", updatedAt: "2026-12-01T15:00:00.000Z", updatedByName: "Rosa" });
    expect(spies.analysis).toHaveBeenCalledWith({ month: "2026-11" });

    const written = await send(EDIT[0]!);
    expect(written.statusCode).toBe(200);
    expect(spies.updateAnalysis).toHaveBeenCalledWith({
      actorId: "u1",
      month: "2026-11",
      fields: { ...EMPTY_FIELDS, mainMessage: "Mes estable." },
    });

    spies.analysis.mockResolvedValue({ ...ANALYSIS, mainMessage: null, updatedAt: null, updatedByName: null });
    expect((await send(READ[3]!)).json()).toMatchObject({ updatedAt: null, updatedByName: null });

    spies.updateAnalysis.mockRejectedValue(new SupervisionMetricsAnalysisInvalidError({ path: "decisions" }));
    const invalid = await send(EDIT[0]!);
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json()).toMatchObject({ reason: "supervision.metrics_analysis_invalid" });
  });

  it("refuses an analysis body with a missing or mistyped field", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const { decisions: _decisions, ...missing } = EMPTY_FIELDS;
    expect((await send({ ...EDIT[0]!, payload: missing })).statusCode).toBe(400);
    expect((await send({ ...EDIT[0]!, payload: { ...EMPTY_FIELDS, actions: 3 } })).statusCode).toBe(400);
    expect(spies.updateAnalysis).not.toHaveBeenCalled();
  });

  it("reads and updates the settings, and maps an out-of-range percentage to 422", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await send(READ[4]!)).json()).toEqual({ institutionalPercent: 10 });
    const updated = await send(CONFIGURE[0]!);
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({ institutionalPercent: 15 });
    expect(spies.updateSettings).toHaveBeenCalledWith({ actorId: "u1", institutionalPercent: 15 });
    spies.updateSettings.mockRejectedValue(new SupervisionMetricsSettingsInvalidError({ path: "institutionalPercent" }));
    const invalid = await send(CONFIGURE[0]!);
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json()).toMatchObject({ reason: "supervision.metrics_settings_invalid", path: "institutionalPercent" });
  });
});
