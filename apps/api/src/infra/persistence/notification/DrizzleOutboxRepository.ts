import { isPushEmailKey, type EmailCopy, type EmailNotification, type EmailTemplateKey, type Locale } from "@ooc/domain";
import { outbox } from "@ooc/db";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
/** A transaction in practice; anything that can insert, in type. */
type OutboxWriter = Pick<Tx, "insert">;

export type OutboxStatus = "pending" | "sent" | "blocked" | "failed";

export interface OutboxEmailRow {
  id: string;
  templateKey: EmailTemplateKey;
  recipient: string;
  locale: Locale;
  vars: Record<string, unknown>;
  status: OutboxStatus;
  attempts: number;
  /** A proof from the e-mail screen (OOC-89): the subject goes out marked. */
  isProof: boolean;
  /** A proof of a draft (OOC-60): the words to send it with. Null otherwise. */
  templateCopy: EmailCopy | null;
  /** What the worker attaches (OOC-177); null: nothing. */
  attachment: OutboxAttachmentRef | null;
}

/**
 * The outbox's reference to a file the worker builds at send time (OOC-177) —
 * never the bytes. One kind today: a version of a teacher's monthly report.
 */
export type OutboxAttachmentRef = { kind: "supervision_report"; reportId: string };

/** The column as written, or null when it is empty or not a reference we know. */
export function outboxAttachmentRefOf(value: unknown): OutboxAttachmentRef | null {
  if (!value || typeof value !== "object") return null;
  const ref = value as { kind?: unknown; reportId?: unknown };
  return ref.kind === "supervision_report" && typeof ref.reportId === "string"
    ? { kind: "supervision_report", reportId: ref.reportId }
    : null;
}

/**
 * The half of the outbox the delivery side uses: find what is pending and
 * record what happened to it. Every transition is guarded on
 * `status = 'pending'`, so a row that already reached an end state is never
 * moved again — a job that runs twice cannot turn a `sent` into a `failed`.
 */
export interface IOutboxStore {
  listPendingIds(limit: number): Promise<string[]>;
  findById(id: string): Promise<OutboxEmailRow | null>;
  /** `templateVersionId`: the published wording it went out with (OOC-60); null = the repository's. */
  markSent(id: string, providerMessageId: string, templateVersionId?: string | null): Promise<void>;
  markBlocked(id: string): Promise<void>;
  /** Counts the attempt and keeps the error code; `final` gives up on it. */
  recordFailedAttempt(id: string, errorCode: string, final: boolean): Promise<void>;
}

/**
 * The write half — called by the repositories that own a business
 * transaction, with THEIR transaction, so the message and the change that
 * caused it commit or roll back together. ON CONFLICT on `dedupe_key` makes a
 * second write of the same message a no-op.
 */
export async function insertOutboxEmails(tx: OutboxWriter, notifications: EmailNotification[]): Promise<void> {
  if (notifications.length === 0) return;

  await tx
    .insert(outbox)
    .values(
      notifications.map((notification) => ({
        channel: "email",
        templateKey: notification.templateKey,
        recipient: notification.to,
        locale: notification.locale,
        vars: notification.vars,
        dedupeKey: notification.dedupeKey,
        pushStatus: pushStatusFor(notification.templateKey),
      })),
    )
    .onConflictDoNothing({ target: outbox.dedupeKey });
}

/**
 * Whether a new outbox row also goes out as a push (OOC-51): `pending` for the
 * steps of the student's journey, null for everything else. Every writer of a
 * business e-mail sets it with the row; a proof and a resend never do — the
 * person already got the push of the original.
 */
export function pushStatusFor(templateKey: string): "pending" | null {
  return isPushEmailKey(templateKey) ? "pending" : null;
}

/**
 * The vars that carry a one-time secret: a link with a raw token (activation,
 * password reset) or the checkout's verification code. The tables behind them
 * keep only hashes, so once a row reaches an end state nobody needs the secret
 * any more, and leaving it in `vars` would undo that hashing. Every final
 * transition strips them in the same UPDATE; a non-final failed attempt keeps
 * them, because the retry still has to send them.
 */
const stripOneTimeSecrets = sql`${outbox.vars} - 'accessUrl' - 'resetUrl' - 'code'`;

export class DrizzleOutboxRepository implements IOutboxStore {
  constructor(private readonly db: Db) {}

  async listPendingIds(limit: number): Promise<string[]> {
    const rows = await this.db
      .select({ id: outbox.id })
      .from(outbox)
      .where(eq(outbox.status, "pending"))
      .orderBy(asc(outbox.createdAt))
      .limit(limit);

    return rows.map((row) => row.id);
  }

  async findById(id: string): Promise<OutboxEmailRow | null> {
    const [row] = await this.db
      .select({
        id: outbox.id,
        templateKey: outbox.templateKey,
        recipient: outbox.recipient,
        locale: outbox.locale,
        vars: outbox.vars,
        status: outbox.status,
        attempts: outbox.attempts,
        isProof: outbox.isProof,
        templateCopy: outbox.templateCopy,
        attachment: outbox.attachment,
      })
      .from(outbox)
      .where(eq(outbox.id, id));

    if (!row) return null;

    return {
      ...row,
      templateKey: row.templateKey as EmailTemplateKey,
      locale: row.locale as Locale,
      vars: row.vars as Record<string, unknown>,
      status: row.status as OutboxStatus,
      templateCopy: (row.templateCopy as EmailCopy | null) ?? null,
      // A column we cannot read still means "this e-mail has a file": it turns
      // into a reference to nothing, which fails the row instead of sending
      // the e-mail without its file.
      attachment: row.attachment == null ? null : (outboxAttachmentRefOf(row.attachment) ?? { kind: "supervision_report", reportId: "" }),
    };
  }

  async markSent(id: string, providerMessageId: string, templateVersionId: string | null = null): Promise<void> {
    await this.db
      .update(outbox)
      .set({
        status: "sent",
        vars: stripOneTimeSecrets,
        providerMessageId,
        templateVersionId,
        attempts: sql`${outbox.attempts} + 1`,
        lastError: null,
        sentAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(outbox.id, id), eq(outbox.status, "pending")));
  }

  async markBlocked(id: string): Promise<void> {
    await this.db
      .update(outbox)
      .set({ status: "blocked", vars: stripOneTimeSecrets, updatedAt: new Date() })
      .where(and(eq(outbox.id, id), eq(outbox.status, "pending")));
  }

  async recordFailedAttempt(id: string, errorCode: string, final: boolean): Promise<void> {
    await this.db
      .update(outbox)
      .set({
        ...(final ? { status: "failed", vars: stripOneTimeSecrets } : {}),
        attempts: sql`${outbox.attempts} + 1`,
        lastError: errorCode,
        updatedAt: new Date(),
      })
      .where(and(eq(outbox.id, id), eq(outbox.status, "pending")));
  }
}
