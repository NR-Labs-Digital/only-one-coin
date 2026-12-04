import type { EmailNotification, EmailScheduleSlot } from "../notification/EmailNotification.js";
import { DEFAULT_LOCALE } from "../notification/EmailNotification.js";

/**
 * "Almost full" (OOC-216): the seats a class group holds — within capacity
 * and above it (OOC-155) — reach `percent` of its capacity. Compared in
 * integers, never a float: 100 × seats ≥ percent × capacity. The API writes
 * the same comparison in SQL (`almostFullClassGroup()`); this is the rule's
 * readable copy, and what the tests pin.
 */
export function isAlmostFull(params: { seatsTaken: number; seatsOver: number; capacity: number; percent: number }): boolean {
  if (params.capacity <= 0) return false;
  return 100 * (params.seatsTaken + params.seatsOver) >= params.percent * params.capacity;
}

/**
 * The statuses a class group can be almost full in: still selling. A running
 * class group is usually above the threshold for its whole run and sells no
 * more seats, so counting it would only make the menu's number meaningless.
 */
export const ALMOST_FULL_STATUSES = ["enrolling"] as const;

export interface AlmostFullClassGroupFacts {
  classGroupId: string;
  code: string;
  courseName: string;
  periodName: string;
  slots: EmailScheduleSlot[];
  /** Seats held, within capacity and above it. */
  seatsTaken: number;
  capacity: number;
  percent: number;
  /** The class group's page in the backoffice — absolute. */
  classGroupUrl: string;
}

export interface AlmostFullRecipient {
  userId: string;
  email: string;
  name: string;
}

/**
 * One e-mail per staff account told about the class group (OOC-216), in
 * es-PE — the staff e-mails' language (the account's preference is not read
 * by any e-mail yet, CLAUDE.md §4). Keyed by class group and account, so a
 * class group re-armed by a capacity raise and crossing again is a new key
 * only through `round` (the instant it was marked).
 */
export function almostFullEmails(
  facts: AlmostFullClassGroupFacts,
  recipients: readonly AlmostFullRecipient[],
  round: string,
): EmailNotification[] {
  return recipients.map((recipient) => ({
    templateKey: "class_group_almost_full",
    to: recipient.email,
    locale: DEFAULT_LOCALE,
    vars: {
      recipientName: firstName(recipient.name),
      courseName: facts.courseName,
      classGroupCode: facts.code,
      periodName: facts.periodName,
      slots: facts.slots,
      seatsTaken: facts.seatsTaken,
      capacity: facts.capacity,
      percent: facts.percent,
      classGroupUrl: facts.classGroupUrl,
    },
    dedupeKey: `class_group_almost_full:${facts.classGroupId}:${round}:${recipient.userId}`,
  }));
}

function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}
