import {
  SupervisionReportAlreadySentError,
  SupervisionReportMonthOpenError,
  SupervisionReportTeacherWithoutEmailError,
  SupervisionReportTopicNameTakenError,
  type AuthenticatedUser,
  type Role,
  type StoredReport,
} from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";

/**
 * Teacher report routes (OOC-174) and the CI gate §6.5 for them: listing,
 * generating, remaking and downloading is `supervision.reports`; the topics
 * are read with it and edited with `supervision.configure`.
 */

const TEACHER = "0195f5d2-0000-7000-8000-0000000174d1";
const TOPIC = "0195f5d2-0000-7000-8000-0000000174e1";
const cookies = { [SESSION_COOKIE_NAME]: "token" };
const TOPIC_BODY = { name: "Puntualidad", keywords: ["puntual*"], position: 1 };

const REPORT: StoredReport = {
  id: "r1",
  teacherId: TEACHER,
  month: "2026-11",
  version: 2,
  data: {
    teacherName: "Ana Docente",
    teacherFirstName: "Ana",
    month: "2026-11",
    modules: [],
    cards: [],
    summary: { strengths: [], workOn: [] },
  },
  inputKey: "k",
  createdAt: new Date("2026-12-01T15:00:00.000Z"),
  createdByName: "Rosa",
};

const REPORTS = [
  { method: "GET" as const, url: "/api/v1/supervision/reports?month=2026-11" },
  { method: "POST" as const, url: "/api/v1/supervision/reports/generate", payload: { month: "2026-11" } },
  { method: "POST" as const, url: `/api/v1/supervision/reports/${TEACHER}/2026-11/regenerate` },
  { method: "GET" as const, url: `/api/v1/supervision/reports/${TEACHER}/2026-11/pdf` },
  { method: "GET" as const, url: "/api/v1/supervision/report-topics" },
];
const SENDING = [
  { method: "POST" as const, url: "/api/v1/supervision/reports/send", payload: { month: "2026-11" } },
  { method: "POST" as const, url: `/api/v1/supervision/reports/${TEACHER}/2026-11/send` },
  { method: "POST" as const, url: "/api/v1/supervision/reports/proof", payload: { month: "2026-11" } },
];
const CONFIGURE = [
  { method: "POST" as const, url: "/api/v1/supervision/report-topics", payload: TOPIC_BODY },
  { method: "PUT" as const, url: `/api/v1/supervision/report-topics/${TOPIC}`, payload: TOPIC_BODY },
  { method: "DELETE" as const, url: `/api/v1/supervision/report-topics/${TOPIC}` },
];

type Route = { method: "GET" | "POST" | "PUT" | "DELETE"; url: string; payload?: unknown };

describe("the supervision report routes", () => {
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
    const uc = container.useCases.supervision.reports;
    return {
      list: vi.spyOn(uc.list, "run").mockResolvedValue({
        month: "2026-11",
        canGenerate: true,
        rows: [
          {
            teacherId: TEACHER,
            teacherName: "Ana Docente",
            qualified: 3,
            report: { version: 2, createdAt: new Date("2026-12-01T15:00:00.000Z"), createdByName: "Rosa" },
            stale: true,
            active: false,
            hasPersonalEmail: true,
            send: {
              last: {
                reportId: "r1",
                version: 2,
                recipient: "ana.personal@mail.com",
                attempt: 1,
                sentAt: new Date("2026-12-02T15:00:00.000Z"),
                sentByName: "Rosa",
                delivery: "bounced",
              },
              sameAsCurrent: true,
              neverSentCurrent: false,
              canRetry: true,
              nextAttempt: 2,
            },
          },
        ],
      }),
      send: vi.spyOn(uc.send, "run").mockResolvedValue({ sent: 3, withoutEmail: 1, stale: 1 }),
      sendOne: vi.spyOn(uc.sendOne, "run").mockResolvedValue({ attempt: 2 }),
      sendProof: vi.spyOn(uc.sendProof, "run").mockResolvedValue({ sent: 3 }),
      generate: vi.spyOn(uc.generate, "run").mockResolvedValue({ created: 4 }),
      regenerate: vi.spyOn(uc.regenerate, "run").mockResolvedValue(REPORT),
      get: vi.spyOn(uc.get, "run").mockResolvedValue(REPORT),
      pdf: vi
        .spyOn(container.documents.supervisionReports, "render")
        .mockResolvedValue({ pdf: new Uint8Array([37, 80, 68, 70]), fileName: "reporte-supervision-ana-docente-2026-11.pdf" }),
      topics: vi.spyOn(uc.topics, "run").mockResolvedValue([{ id: TOPIC, ...TOPIC_BODY }]),
      createTopic: vi.spyOn(uc.createTopic, "run").mockResolvedValue({ id: TOPIC }),
      updateTopic: vi.spyOn(uc.updateTopic, "run").mockResolvedValue(),
      retireTopic: vi.spyOn(uc.retireTopic, "run").mockResolvedValue(),
    };
  }

  it.each([...REPORTS, ...CONFIGURE, ...SENDING])("refuses $method $url without a session", async (route) => {
    expect((await app.inject({ method: route.method, url: route.url })).statusCode).toBe(401);
  });

  it.each<Role>(["analyst", "billing", "sales", "support", "enrollment_supervisor", "academic_assistant", "teacher", "student"])(
    "refuses %s every route",
    async (role) => {
      signIn(role);
      stub();
      for (const route of [...REPORTS, ...CONFIGURE, ...SENDING]) {
        expect((await send(route)).statusCode, `${route.method} ${route.url}`).toBe(403);
      }
    },
  );

  it("lists the month with dates as ISO strings", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(REPORTS[0]!);
    expect(response.statusCode).toBe(200);
    expect(spies.list).toHaveBeenCalledWith({ month: "2026-11" });
    expect(response.json()).toEqual({
      month: "2026-11",
      canGenerate: true,
      rows: [
        {
          teacherId: TEACHER,
          teacherName: "Ana Docente",
          qualified: 3,
          report: { version: 2, createdAt: "2026-12-01T15:00:00.000Z", createdByName: "Rosa" },
          stale: true,
          active: false,
          hasPersonalEmail: true,
          send: {
            last: { version: 2, attempt: 1, sentAt: "2026-12-02T15:00:00.000Z", sentByName: "Rosa", delivery: "bounced" },
            sameAsCurrent: true,
            neverSentCurrent: false,
            canRetry: true,
          },
        },
      ],
      canSend: true,
    });
    // The teacher's address never leaves the API.
    expect(response.body).not.toContain("@");
  });

  it("sends the month as the session (OOC-177)", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(SENDING[0]!);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ sent: 3, withoutEmail: 1, stale: 1 });
    expect(spies.send).toHaveBeenCalledWith({ actorId: "u1", month: "2026-11" });
  });

  it("sends one teacher's report and maps already-sent to 409, no e-mail to 422 (OOC-177)", async () => {
    signIn("admin");
    const spies = stub();
    const response = await send(SENDING[1]!);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ attempt: 2 });
    expect(spies.sendOne).toHaveBeenCalledWith({ actorId: "u1", teacherId: TEACHER, month: "2026-11" });
    spies.sendOne.mockRejectedValue(new SupervisionReportAlreadySentError());
    const sent = await send(SENDING[1]!);
    expect(sent.statusCode).toBe(409);
    expect(sent.json()).toMatchObject({ reason: "supervision_report.already_sent" });
    spies.sendOne.mockRejectedValue(new SupervisionReportTeacherWithoutEmailError());
    const none = await send(SENDING[1]!);
    expect(none.statusCode).toBe(422);
    expect(none.json()).toMatchObject({ reason: "supervision_report.teacher_without_email" });
  });

  it("sends a proof to the session's own e-mail (OOC-177)", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(SENDING[2]!);
    expect(response.statusCode).toBe(202);
    expect(response.json()).toEqual({ sent: 3 });
    expect(spies.sendProof).toHaveBeenCalledWith({ actorId: "u1", actorEmail: "x@example.com", month: "2026-11" });
  });

  it("refuses a month that is not YYYY-MM before the use case", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await app.inject({ method: "GET", url: "/api/v1/supervision/reports?month=2026-13", cookies })).statusCode).toBe(400);
    expect((await app.inject({ method: "GET", url: "/api/v1/supervision/reports", cookies })).statusCode).toBe(400);
    expect((await send({ ...REPORTS[1]!, payload: { month: "nov" } })).statusCode).toBe(400);
    expect((await send({ method: "GET", url: `/api/v1/supervision/reports/${TEACHER}/2026-1/pdf` })).statusCode).toBe(400);
    expect(spies.list).not.toHaveBeenCalled();
    expect(spies.generate).not.toHaveBeenCalled();
    expect(spies.get).not.toHaveBeenCalled();
  });

  it("generates as the session and maps an open month to 422", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(REPORTS[1]!);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ created: 4 });
    expect(spies.generate).toHaveBeenCalledWith({ actorId: "u1", month: "2026-11" });
    spies.generate.mockRejectedValue(new SupervisionReportMonthOpenError());
    const open = await send(REPORTS[1]!);
    expect(open.statusCode).toBe(422);
    expect(open.json()).toMatchObject({ reason: "supervision_report.month_open" });
  });

  it("remakes one teacher's report and answers the new version", async () => {
    signIn("admin");
    const spies = stub();
    const response = await send(REPORTS[2]!);
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ version: 2, createdAt: "2026-12-01T15:00:00.000Z" });
    expect(spies.regenerate).toHaveBeenCalledWith({ actorId: "u1", teacherId: TEACHER, month: "2026-11" });
  });

  it("downloads the PDF of the current version, not cached", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    const response = await send(REPORTS[3]!);
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toBe("application/pdf");
    expect(response.headers["content-disposition"]).toContain("reporte-supervision-ana-docente-2026-11.pdf");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(spies.get).toHaveBeenCalledWith({ actorId: "u1", teacherId: TEACHER, month: "2026-11" });
    expect(spies.pdf).toHaveBeenCalledWith(REPORT.data);
  });

  it("reads the topics with supervision.reports and edits them only with supervision.configure", async () => {
    signIn("academic_supervisor");
    const spies = stub();
    expect((await send(REPORTS[4]!)).json()).toEqual({ items: [{ id: TOPIC, ...TOPIC_BODY }] });
    expect((await send(CONFIGURE[0]!)).json()).toEqual({ id: TOPIC });
    expect(spies.createTopic).toHaveBeenCalledWith({ actorId: "u1", fields: TOPIC_BODY });
    expect((await send(CONFIGURE[1]!)).statusCode).toBe(204);
    expect(spies.updateTopic).toHaveBeenCalledWith({ actorId: "u1", id: TOPIC, fields: TOPIC_BODY });
    expect((await send(CONFIGURE[2]!)).statusCode).toBe(204);
    expect(spies.retireTopic).toHaveBeenCalledWith({ actorId: "u1", id: TOPIC });
    spies.createTopic.mockRejectedValue(new SupervisionReportTopicNameTakenError());
    expect((await send(CONFIGURE[0]!)).statusCode).toBe(409);
  });

  it("refuses a topic with mistyped fields before the use case", async () => {
    signIn("admin");
    const spies = stub();
    expect((await send({ ...CONFIGURE[0]!, payload: { name: "X", keywords: "x", position: 1 } })).statusCode).toBe(400);
    expect((await send({ ...CONFIGURE[0]!, payload: { name: "X", keywords: ["x"] } })).statusCode).toBe(400);
    expect(spies.createTopic).not.toHaveBeenCalled();
  });
});
