import type { EmailDeliveryStatus } from "../../notification/emailDelivery.js";

/**
 * Whether a teacher's monthly report went out by e-mail (OOC-177). Each send
 * is one attempt of one report version to one address; the e-mail's fate is
 * the outbox's, read back, never written again.
 */

/** What became of an attempt, as the screen says it. */
export type ReportDelivery = "queued" | "sent" | "delivered" | "bounced" | "blocked" | "failed";

/** What a person may try again: the e-mail did not arrive. */
export const RETRYABLE_DELIVERIES: ReadonlySet<ReportDelivery> = new Set<ReportDelivery>(["bounced", "blocked", "failed"]);

/** The outbox row's state (whether we handed it over) and the provider's latest word after that. */
export function reportDeliveryOf(
  outboxStatus: "pending" | "sent" | "blocked" | "failed",
  deliveryStatus: EmailDeliveryStatus | null,
): ReportDelivery {
  if (outboxStatus === "pending") return "queued";
  if (outboxStatus === "failed") return "failed";
  if (outboxStatus === "blocked") return "blocked";
  switch (deliveryStatus) {
    case null:
      return "sent";
    case "delivered":
      return "delivered";
    case "soft_bounced":
    case "hard_bounced":
      return "bounced";
    case "blocked":
    case "unsubscribed":
      return "blocked";
  }
}

export interface ReportSendRecord {
  /** The report version sent. */
  reportId: string;
  version: number;
  recipient: string;
  attempt: number;
  sentAt: Date;
  sentByName: string | null;
  delivery: ReportDelivery;
}

export interface ReportSendState {
  /** The newest send of the teacher's month, whatever version or address. */
  last: ReportSendRecord | null;
  /** `last` is of the current version and the current address. */
  sameAsCurrent: boolean;
  /** There is a report and an address, and that pair was never sent: the lot sends it. */
  neverSentCurrent: boolean;
  /** The pair's newest attempt did not arrive: one more may be sent, one by one. */
  canRetry: boolean;
  /** The attempt number the pair's next send takes. */
  nextAttempt: number;
}

const addressKey = (email: string) => email.trim().toLowerCase();

/**
 * A teacher's sends of the month against the report and e-mail of today. The
 * pair (version, address) is what is never sent twice — unless its newest
 * attempt bounced, was blocked or failed.
 */
export function reportSendStateOf(
  sends: ReportSendRecord[],
  current: { reportId: string; email: string | null } | null,
): ReportSendState {
  const last = sends.reduce<ReportSendRecord | null>((newest, s) => (!newest || s.sentAt > newest.sentAt ? s : newest), null);
  const email = current?.email?.trim() ? addressKey(current.email) : null;
  if (!current || !email) {
    return { last, sameAsCurrent: false, neverSentCurrent: false, canRetry: false, nextAttempt: 1 };
  }
  const isPair = (s: ReportSendRecord) => s.reportId === current.reportId && addressKey(s.recipient) === email;
  const pair = sends.filter(isPair);
  const newest = pair.reduce<ReportSendRecord | null>((top, s) => (!top || s.attempt > top.attempt ? s : top), null);
  return {
    last,
    sameAsCurrent: last !== null && isPair(last),
    neverSentCurrent: newest === null,
    canRetry: newest !== null && RETRYABLE_DELIVERIES.has(newest.delivery),
    nextAttempt: (newest?.attempt ?? 0) + 1,
  };
}
