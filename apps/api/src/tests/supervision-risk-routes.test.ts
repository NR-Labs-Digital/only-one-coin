import {
  DEFAULT_RISK_RULES,
  SupervisionRiskMonthClosedError,
  SupervisionRiskRulesInvalidError,
  type AuthenticatedUser,
  type RiskMonthView,
  type Role,
} from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";

/**
 * Risk pyramid routes (OOC-214) and the CI gate §6.5 for them: reading the
 * month, the history and the rules is `supervision.metrics`; adjusting a
 * level and closing the month is `supervision.edit_all`; editing the rules
 * is `supervision.configure`.
 */

const TEACHER = "0195f5d2-0000-7000-8000-0000000214d1";
const cookies = { [SESSION_COOKIE_NAME]: "token" };
const ADJUST = { level: "high", reason: "Reincidencia." };

const VIEW: RiskMonthView = {
  month: "2026-11",
  closed: { closedAt: new Date("2026-12-01T15:00:00.000Z"), closedByName: "Rosa" },
  lateRecords: 2,
  levelCounts: { standout: 0, none: 0, low: 0, medium: 0, high: 1 },
  rows: [
    {
      teacherId: TEACHER,
      teacherName: "Ana",
      supervisionCount: 2,
      scoreSum: 9,
      scoreCount: 3,
      supervisionPoints: 12,
      incidentPoints: 5,
      totalPoints: 17,
      grave: true,
      trend: "worsened",
      calcNote: "grave",
      autoLevel: "medium",
      topFailures: [{ kind: "criterion", key: "E3", label: "Trato respetuoso", count: 2 }, { kind: "late", count: 1 }],
      adjustedLevel: "high",
      adjustmentReason: "Reincidencia.",
      finalLevel: "high",
      previousLevel: "low",
      previousProvisional: true,
    },
  ],
};

const READ = [
  { method: "GET" as const, url: "/api/v1/supervision/risk" },
  { method: "GET" as const, url: "/api/v1/supervision/risk?month=2026-11" },
  { method: "GET" as const, url: `/api/v1/supervision/risk/2026-11/teachers/${TEACHER}/adjustments` },
  { method: "GET" as const, url: "/api/v1/supervision/risk/rules" },
  { method: "GET" as const, url: `/api/v1/supervision/risk/2026-11/teachers/${TEACHER}/incidents` },
];
const EDIT = [
  { method: "POST" as const, url: `/api/v1/supervision/risk/2026-11/teachers/${TEACHER}/adjustment`, payload: ADJUST },
  { method: "POST" as const, url: "/api/v1/supervision/risk/2026-11/close" },
];
const CONFIGURE = [{ method: "PUT" as const, url: "/api/v1/supervision/risk/rules", payload: DEFAULT_RISK_RULES }];

type Route = { method: "GET" | "POST" | "PUT"; url: string; payload?: unknown };

describe("the supervision risk routes", () => {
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

  const send = (route: Route) =>
    app.inject({ method: route.method, url: route.url, cookies, ...(route.payload ? { payload: route.payload as object } : {}) });

  function stub() {
    const uc = container.useCases.supervision.risk;
    return {
      month: vi.spyOn(uc.month, "run").mockResolvedValue(VIEW),
      adjust: vi.spyOn(uc.adjust, "run").mockResolvedValue(),
      adjustments: vi.spyOn(uc.adjustments, "run").mockResolvedValue([
        { teacherId: TEACHER, level: "high", reason: "Reincidencia.", createdAt: new Date("2026-12-01T14:00:00.000Z"), createdByName: "Rosa" },
      ]),
      incidents: vi.spyOn(uc.incidents, "run").mockResolvedValue([
        { incidentDate: "2026-11-20", typeName: "Otro", points: 2, grave: false },
      ]),
      close: vi.spyOn(uc.close, "run").mockResolvedValue({ teachers: 12 }),
      rules: vi.spyOn(uc.rules, "run").mockResolvedValue({ rules: DEFAULT_RISK_RULES, criteria: [{ key: "E3", label: "Trato respetuoso" }] }),
      updateRules: vi.spyOn(uc.updateRules, "run").mockResolvedValue(DEFAULT_RISK_RULES),
    };
  }

  it.each([...READ, ...EDIT, ...CONFIGURE])("refuses $method $url without a session", async (route) => {
    expect((await app.inject({ method: route.method, url: route.url })).statusCode).toBe(401);
  });

  it.each<Role>(["billing", "sales", "support", "enrollment_supervisor", "academic_assistant", "teacher", "student"])(
    "refuses %s every route",
    async (role) => {
      signIn(role);
      for (const route of [...READ, ...EDIT, ...CONFIGURE]) {
        expect((await send(route)).statusCode, `${route.method} ${route.url}`).toBe(403);
      }
    },
  );

  it("lets the analyst read and nothing else", async () => {
    signIn("analyst");
    stub();
    for (const route of READ) expect((await send(route)).statusCode, route.url).toBe(200);
    for (const route of [...EDIT, ...CONFIGURE]) expect((await send(route)).statusCode, route.url).toBe(403);
  });

  it("reads the month with dates as ISO strings and the default month left to the use case", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(READ[0]!);
    expect(response.statusCode).toBe(200);
    expect(spies.month).toHaveBeenCalledWith({});
    const body = response.json();
    expect(body.closed).toEqual({ closedAt: "2026-12-01T15:00:00.000Z", closedByName: "Rosa" });
    expect(body.rows[0]).toMatchObject({
      teacherName: "Ana",
      finalLevel: "high",
      previousLevel: "low",
      previousProvisional: true,
      topFailures: [{ kind: "criterion", key: "E3", label: "Trato respetuoso", count: 2 }, { kind: "late", count: 1 }],
    });
    await send(READ[1]!);
    expect(spies.month).toHaveBeenLastCalledWith({ month: "2026-11" });
  });

  it("refuses a month that is not YYYY-MM", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    for (const url of [
      "/api/v1/supervision/risk?month=2026-13",
      "/api/v1/supervision/risk?month=2026-1",
      `/api/v1/supervision/risk/2026-13/teachers/${TEACHER}/adjustments`,
    ]) {
      expect((await app.inject({ method: "GET", url, cookies })).statusCode, url).toBe(400);
    }
    expect((await app.inject({ method: "POST", url: "/api/v1/supervision/risk/nope/close", cookies })).statusCode).toBe(400);
    expect(spies.month).not.toHaveBeenCalled();
    expect(spies.close).not.toHaveBeenCalled();
  });

  it("lists the teacher's incidents of the month with only day, type, points and GRAVE", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(READ[4]!);
    expect(response.statusCode).toBe(200);
    expect(spies.incidents).toHaveBeenCalledWith({ month: "2026-11", teacherId: TEACHER });
    expect(response.json()).toEqual({ items: [{ incidentDate: "2026-11-20", typeName: "Otro", points: 2, grave: false }] });
  });

  it("lists the adjustment history with ISO dates", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(READ[2]!);
    expect(spies.adjustments).toHaveBeenCalledWith({ month: "2026-11", teacherId: TEACHER });
    expect(response.json()).toEqual({
      items: [{ teacherId: TEACHER, level: "high", reason: "Reincidencia.", createdAt: "2026-12-01T14:00:00.000Z", createdByName: "Rosa" }],
    });
  });

  it("adjusts a level as the session and maps a closed month to 409", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await send(EDIT[0]!)).statusCode).toBe(204);
    expect(spies.adjust).toHaveBeenCalledWith({ actorId: "u1", month: "2026-11", teacherId: TEACHER, level: "high", reason: "Reincidencia." });
    await send({ ...EDIT[0]!, payload: { level: null, reason: "Volver." } });
    expect(spies.adjust).toHaveBeenLastCalledWith({ actorId: "u1", month: "2026-11", teacherId: TEACHER, level: null, reason: "Volver." });
    spies.adjust.mockRejectedValue(new SupervisionRiskMonthClosedError());
    const closed = await send(EDIT[0]!);
    expect(closed.statusCode).toBe(409);
    expect(closed.json()).toMatchObject({ reason: "supervision.risk_month_closed" });
  });

  it("refuses an adjustment with a level outside the five", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await send({ ...EDIT[0]!, payload: { level: "critical", reason: "x" } })).statusCode).toBe(400);
    expect((await send({ ...EDIT[0]!, payload: { reason: "x" } })).statusCode).toBe(400);
    expect(spies.adjust).not.toHaveBeenCalled();
  });

  it("closes the month and answers how many teachers were frozen", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(EDIT[1]!);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ teachers: 12 });
    expect(spies.close).toHaveBeenCalledWith({ actorId: "u1", month: "2026-11" });
  });

  it("reads and updates the rules, and maps an invalid rule to 422", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await send(READ[3]!)).json()).toEqual({ rules: DEFAULT_RISK_RULES, criteria: [{ key: "E3", label: "Trato respetuoso" }] });
    const updated = await send(CONFIGURE[0]!);
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({ rules: DEFAULT_RISK_RULES });
    expect(spies.updateRules).toHaveBeenCalledWith({ actorId: "u1", rules: DEFAULT_RISK_RULES });
    spies.updateRules.mockRejectedValue(new SupervisionRiskRulesInvalidError({ path: "lowPoints" }));
    const invalid = await send(CONFIGURE[0]!);
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json()).toMatchObject({ reason: "supervision.risk_rules_invalid" });
  });

  it("refuses rules with a missing or mistyped field before the use case", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const { lowPoints: _lowPoints, ...missing } = DEFAULT_RISK_RULES;
    expect((await send({ ...CONFIGURE[0]!, payload: missing })).statusCode).toBe(400);
    expect((await send({ ...CONFIGURE[0]!, payload: { ...DEFAULT_RISK_RULES, lowerIfImproved: "yes" } })).statusCode).toBe(400);
    expect(spies.updateRules).not.toHaveBeenCalled();
  });
});
