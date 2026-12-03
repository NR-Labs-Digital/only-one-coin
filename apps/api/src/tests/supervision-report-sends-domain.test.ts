import { reportDeliveryOf, reportSendStateOf, type ReportSendRecord } from "@ooc/domain";
import { describe, expect, it } from "vitest";

const send = (overrides: Partial<ReportSendRecord>): ReportSendRecord => ({
  reportId: "v1",
  version: 1,
  recipient: "ana@mail.com",
  attempt: 1,
  sentAt: new Date("2026-12-02T15:00:00Z"),
  sentByName: "Coord",
  delivery: "delivered",
  ...overrides,
});

describe("reportDeliveryOf (OOC-177)", () => {
  it.each([
    ["pending", null, "queued"],
    ["failed", null, "failed"],
    ["blocked", null, "blocked"],
    ["sent", null, "sent"],
    ["sent", "delivered", "delivered"],
    ["sent", "soft_bounced", "bounced"],
    ["sent", "hard_bounced", "bounced"],
    ["sent", "blocked", "blocked"],
    ["sent", "unsubscribed", "blocked"],
  ] as const)("%s + %s → %s", (status, delivery, expected) => {
    expect(reportDeliveryOf(status, delivery)).toBe(expected);
  });
});

describe("reportSendStateOf (OOC-177)", () => {
  const current = { reportId: "v1", email: "ana@mail.com" };

  it("has never sent: attempt 1", () => {
    expect(reportSendStateOf([], current)).toEqual({ last: null, sameAsCurrent: false, neverSentCurrent: true, canRetry: false, nextAttempt: 1 });
  });

  it("a delivered send of the pair is done", () => {
    expect(reportSendStateOf([send({})], current)).toMatchObject({ sameAsCurrent: true, neverSentCurrent: false, canRetry: false, nextAttempt: 2 });
  });

  it("a queued or sent-without-word send is not retried", () => {
    for (const delivery of ["queued", "sent"] as const) {
      expect(reportSendStateOf([send({ delivery })], current).canRetry).toBe(false);
    }
  });

  it("a bounced, blocked or failed attempt may be retried as the next attempt", () => {
    for (const delivery of ["bounced", "blocked", "failed"] as const) {
      expect(reportSendStateOf([send({ delivery })], current)).toMatchObject({ canRetry: true, nextAttempt: 2 });
    }
  });

  it("only the pair's newest attempt decides", () => {
    const sends = [send({ attempt: 1, delivery: "bounced" }), send({ attempt: 2, delivery: "delivered", sentAt: new Date("2026-12-03T10:00:00Z") })];
    expect(reportSendStateOf(sends, current)).toMatchObject({ canRetry: false, nextAttempt: 3, last: sends[1] });
  });

  it("a new version is unsent", () => {
    expect(reportSendStateOf([send({})], { reportId: "v2", email: "ana@mail.com" })).toMatchObject({
      sameAsCurrent: false,
      neverSentCurrent: true,
      nextAttempt: 1,
    });
  });

  it("a corrected address is unsent; the same address in other case and spaces is the same pair", () => {
    expect(reportSendStateOf([send({ recipient: "ana@old.com" })], { reportId: "v1", email: "Ana@New.com" }).neverSentCurrent).toBe(true);
    expect(reportSendStateOf([send({ recipient: "ANA@mail.com" })], { reportId: "v1", email: " ana@mail.com " }).neverSentCurrent).toBe(false);
  });

  it("without an e-mail or a report nothing can be sent", () => {
    expect(reportSendStateOf([send({ delivery: "bounced" })], { reportId: "v1", email: null })).toMatchObject({
      neverSentCurrent: false,
      canRetry: false,
      sameAsCurrent: false,
    });
    expect(reportSendStateOf([], null)).toMatchObject({ neverSentCurrent: false, canRetry: false, last: null });
  });

  it("last is the newest send overall, whatever its pair", () => {
    const old = send({ recipient: "ana@old.com", sentAt: new Date("2026-12-01T10:00:00Z") });
    const recent = send({ reportId: "v0", version: 0, sentAt: new Date("2026-12-02T10:00:00Z") });
    expect(reportSendStateOf([old, recent], current).last).toBe(recent);
  });
});
