import type { AuthenticatedUser, Role } from "@ooc/domain";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "@/app.js";
import { container } from "@/container.js";
import { SESSION_COOKIE_NAME } from "@/infra/auth/betterAuth.js";

/**
 * CI gate §6.5 for the catalog: every catalog route answers 403 to a role it
 * did not declare. The handler never runs (the authorization hook answers
 * first), so no database is needed.
 */

const ID = "018f2b5c-0000-7000-8000-000000000001";

/** [method, url, a role that must be refused] */
const CASES: [string, string, Role][] = [
  ["GET", "/api/v1/catalog/courses", "billing"],
  ["GET", "/api/v1/catalog/courses", "teacher"],
  ["GET", `/api/v1/catalog/courses/${ID}`, "billing"],
  ["POST", "/api/v1/catalog/courses", "enrollment_supervisor"],
  // Duplicating opens a course (OOC-182): the enrollment supervisor edits a course's options, never opens one.
  ["POST", `/api/v1/catalog/courses/${ID}/duplicate`, "enrollment_supervisor"],
  ["POST", `/api/v1/catalog/courses/${ID}/duplicate`, "analyst"],
  ["PATCH", `/api/v1/catalog/courses/${ID}`, "enrollment_supervisor"],
  ["PATCH", `/api/v1/catalog/courses/${ID}/options`, "analyst"],
  ["POST", `/api/v1/catalog/courses/${ID}/plans`, "enrollment_supervisor"],
  ["PATCH", `/api/v1/catalog/plans/${ID}`, "enrollment_supervisor"],
  ["POST", `/api/v1/catalog/plans/${ID}/prices`, "billing"],
  ["GET", "/api/v1/catalog/periods", "billing"],
  ["POST", "/api/v1/catalog/periods", "academic_supervisor"],
  ["PATCH", `/api/v1/catalog/periods/${ID}`, "sales"],
  ["POST", `/api/v1/catalog/periods/${ID}/duplicate`, "academic_supervisor"],
  ["GET", "/api/v1/catalog/class-groups", "teacher"],
  ["GET", `/api/v1/catalog/class-groups/${ID}`, "billing"],
  ["POST", "/api/v1/catalog/class-groups", "analyst"],
  ["POST", "/api/v1/catalog/class-groups", "sales"],
  ["PATCH", `/api/v1/catalog/class-groups/${ID}`, "support"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/status`, "analyst"],
  // Module runs (OOC-156): whoever edits the class group, nobody who only reads it.
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules`, "analyst"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules`, "teacher"],
  ["PATCH", `/api/v1/catalog/class-groups/${ID}/modules/${ID}`, "analyst"],
  ["PATCH", `/api/v1/catalog/class-groups/${ID}/modules/${ID}`, "teacher"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/retire`, "billing"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/retire`, "sales"],
  // Progression (OOC-156): management and both supervisions; never billing, sales, support or the analyst.
  ["GET", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/progression`, "billing"],
  ["GET", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/progression`, "sales"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/progression`, "analyst"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/progression`, "support"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/progression`, "billing"],
  ["GET", `/api/v1/catalog/class-groups/${ID}/waitlist`, "billing"],
  // The waitlist carries the national id: only who runs class groups reads it (same as GET /students).
  ["GET", `/api/v1/catalog/class-groups/${ID}/waitlist`, "sales"],
  ["GET", `/api/v1/catalog/class-groups/${ID}/waitlist`, "analyst"],
  // The academic supervisor runs class groups (OOC-95) but not the waitlist.
  ["GET", `/api/v1/catalog/class-groups/${ID}/waitlist`, "academic_supervisor"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/waitlist`, "academic_supervisor"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/waitlist`, "sales"],
  // The roster: a teacher gets their own students through their own scope,
  // never through the catalog; billing sees no academic data.
  ["GET", `/api/v1/catalog/class-groups/${ID}/roster`, "teacher"],
  // The academic assistant (OOC-96) reads the catalog and runs the teachers,
  // never the class groups, their progression or the waitlist.
  ["POST", "/api/v1/catalog/class-groups", "academic_assistant"],
  ["PATCH", `/api/v1/catalog/class-groups/${ID}`, "academic_assistant"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/status`, "academic_assistant"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules`, "academic_assistant"],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules/${ID}/progression`, "academic_assistant"],
  ["GET", `/api/v1/catalog/class-groups/${ID}/waitlist`, "academic_assistant"],
  ["POST", "/api/v1/catalog/periods", "academic_assistant"],
  ["GET", `/api/v1/catalog/class-groups/${ID}/roster`, "billing"],
  // The teacher picker (OOC-80) follows who opens class groups — reading the
  // directory is not enough, and the roster carries no contact.
  ["GET", "/api/v1/catalog/teacher-options", "analyst"],
  ["GET", "/api/v1/catalog/teacher-options", "teacher"],
  ["POST", `/api/v1/catalog/waitlist/${ID}/leave`, "support"],
  // Retiring and restoring (CLAUDE.md §1): whoever opens class groups, never
  // billing or a reader — and the live-enrollment count read before it
  // follows the same gate (OOC-70).
  ["POST", `/api/v1/catalog/plan/${ID}/retire`, "billing"],
  ["POST", `/api/v1/catalog/academic_period/${ID}/retire`, "analyst"],
  ["POST", `/api/v1/catalog/plan/${ID}/restore`, "academic_supervisor"],
  ["POST", `/api/v1/catalog/class_group/${ID}/retire`, "academic_supervisor"],
  ["PATCH", `/api/v1/catalog/periods/${ID}`, "academic_supervisor"],
  ["POST", `/api/v1/catalog/academic_period/${ID}/restore`, "sales"],
  ["GET", `/api/v1/catalog/plan/${ID}/state`, "billing"],
  ["GET", `/api/v1/catalog/academic_period/${ID}/state`, "analyst"],
  ["GET", `/api/v1/catalog/course/${ID}/state`, "support"],
  // Deleting a class group nobody touched (23/11/2026): the same gate as retiring.
  ["POST", "/api/v1/catalog/class-groups/delete", "academic_supervisor"],
  ["POST", "/api/v1/catalog/class-groups/delete", "analyst"],
  ["POST", "/api/v1/catalog/class-groups/delete", "billing"],
  ["POST", "/api/v1/catalog/class-groups/delete", "teacher"],
  // The almost-full count (OOC-216): who the alert e-mails, not every catalog reader.
  ["GET", "/api/v1/catalog/class-groups/almost-full", "analyst"],
  ["GET", "/api/v1/catalog/class-groups/almost-full", "academic_supervisor"],
  ["GET", "/api/v1/catalog/class-groups/almost-full", "sales"],
  ["GET", "/api/v1/catalog/class-groups/almost-full", "teacher"],
  // The language list (OOC-128): read with the catalog, changed only by who
  // opens a course.
  ["GET", "/api/v1/catalog/languages", "billing"],
  ["GET", "/api/v1/catalog/languages", "teacher"],
  ["POST", "/api/v1/catalog/languages", "enrollment_supervisor"],
  ["PATCH", `/api/v1/catalog/languages/${ID}`, "academic_supervisor"],
  ["POST", `/api/v1/catalog/languages/${ID}/retire`, "enrollment_supervisor"],
];

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp();
});

afterAll(async () => {
  await app.close();
});

describe("catalog routes refuse undeclared roles", () => {
  it.each(CASES)("%s %s refuses %s", async (method, url, role) => {
    const user: AuthenticatedUser = { id: "u1", email: "x@example.com", name: "X", role, twoFactorEnabled: true };
    vi.spyOn(container.identity.currentSession, "resolve").mockResolvedValue(user);

    const response = await app.inject({
      method: method as "GET",
      url,
      cookies: { [SESSION_COOKIE_NAME]: "token" },
      payload: method === "GET" ? undefined : {},
    });

    expect(response.statusCode).toBe(403);
  });
});

/**
 * The academic supervisor runs class groups and their module runs (OOC-95,
 * decision of 20/11/2026): the authorization hook lets them through, so the
 * empty body reaches validation instead of a 403.
 */
const ACADEMIC_SUPERVISOR_ALLOWED: [string, string][] = [
  ["POST", "/api/v1/catalog/class-groups"],
  ["PATCH", `/api/v1/catalog/class-groups/${ID}`],
  ["POST", `/api/v1/catalog/class-groups/${ID}/status`],
  ["POST", `/api/v1/catalog/class-groups/${ID}/modules`],
  ["PATCH", `/api/v1/catalog/class-groups/${ID}/modules/${ID}`],
  ["GET", "/api/v1/catalog/teacher-options"],
];

describe("the academic supervisor runs class groups", () => {
  it.each(ACADEMIC_SUPERVISOR_ALLOWED)("%s %s lets academic_supervisor through", async (method, url) => {
    const user: AuthenticatedUser = {
      id: "u1",
      email: "x@example.com",
      name: "X",
      role: "academic_supervisor",
      twoFactorEnabled: true,
    };
    vi.spyOn(container.identity.currentSession, "resolve").mockResolvedValue(user);

    const response = await app.inject({
      method: method as "GET",
      url,
      cookies: { [SESSION_COOKIE_NAME]: "token" },
      payload: method === "GET" ? undefined : {},
    });

    expect(response.statusCode).not.toBe(401);
    expect(response.statusCode).not.toBe(403);
  });
});
