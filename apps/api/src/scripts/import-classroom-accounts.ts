// Loads the shared Classroom logins the coordination kept in a spreadsheet
// (CORREOS DOCENTES, OOC-221) into the platform: one account per e-mail, the
// password sealed by the same cipher the API uses, and each teacher row
// matched to a teacher file by name and linked to its account.
//
// It goes through the same code the screens do — CreateClassroomAccountUseCase
// (sealed password, `classroom_account.created` in the audit log),
// UpdatePlatformSettingsUseCase for the per-account cap, and the teacher
// repository's seat lock for the links (with the same `teacher.updated` audit
// line the teacher file writes). Never SQL by hand (CLAUDE.md §6, §9).
//
// The spreadsheet: one row per teacher — name, e-mail, password, and an
// optional note — so an account shows up once per teacher who uses it.
//
// Usage:
//   pnpm --filter @ooc/api import:classroom-accounts -- --file=<xlsx> --out=<dir>
//   pnpm --filter @ooc/api import:classroom-accounts -- --file=<xlsx> --out=<dir> \
//     --commit --actor-email=<staff e-mail> [--max-teachers=12]
//
// Default is a DRY RUN: it reads the database, writes two reports to --out and
// prints a summary — nothing is written. The reports never carry a password.
// --commit writes; against a production database it also needs
// I_UNDERSTAND_THIS_WRITES_PRODUCTION=1. Before writing a single password it
// proves BETTER_AUTH_SECRET is the one the API runs with: a password sealed
// under another key would be unreadable on every screen.
//
// Only names that match exactly one active teacher are linked; everything
// else (no match, more than one, a teacher already on another account, an
// account whose rows disagree on the password) is left in the report for the
// coordination to settle on the screens.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { classroomAccounts, teachers } from "@ooc/db";
import {
  CreateClassroomAccountUseCase,
  UpdatePlatformSettingsUseCase,
  type Teacher,
} from "@ooc/domain";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Config } from "@/config.js";
import { recoveryCodeCipher } from "@/infra/auth/recoveryCodes.js";
import { AesGcmCredentialCipher } from "@/infra/crypto/AesGcmCredentialCipher.js";
import { createDb, type Db } from "@/infra/db/client.js";
import { DrizzleAuditLogRepository } from "@/infra/identity/DrizzleAuditLogRepository.js";
import { DrizzlePlatformSettingsRepository } from "@/infra/persistence/platform/DrizzlePlatformSettingsRepository.js";
import { DrizzleClassroomAccountRepository } from "@/infra/persistence/teacher/DrizzleClassroomAccountRepository.js";
import { DrizzleTeacherRepository } from "@/infra/persistence/teacher/DrizzleTeacherRepository.js";
import { candidatesFor, nameFragments, type RosterTeacher } from "./classroom-import/match.js";
import { readWorkbook } from "./legacy-import/workbook.js";

interface Args {
  file: string;
  out: string;
  commit: boolean;
  actorEmail: string | null;
  maxTeachers: number | null;
}

function parseArgs(): Args {
  const args = process.argv.slice(2);
  const value = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? null;
  const file = value("file");
  const out = value("out");
  if (!file || !out) {
    console.error("Usage: --file=<xlsx> --out=<dir> [--commit --actor-email=<e-mail>] [--max-teachers=<n>]");
    process.exit(1);
  }
  const max = value("max-teachers");
  return {
    file,
    out,
    commit: args.includes("--commit"),
    actorEmail: value("actor-email"),
    maxTeachers: max === null ? null : Number(max),
  };
}

interface SheetRow {
  row: number;
  name: string;
  email: string;
  password: string;
  note: string;
}

function text(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  return String(cell);
}

async function readRows(file: string): Promise<SheetRow[]> {
  const sheets = await readWorkbook(file);
  const rows: SheetRow[] = [];
  for (const sheet of sheets) {
    sheet.rows.forEach((cells, index) => {
      const email = text(cells[1]).trim().toLowerCase();
      if (!email.includes("@")) return;
      rows.push({
        // +2: the header is row 1, and the spreadsheet counts from 1.
        row: index + 2,
        name: text(cells[0]).trim(),
        email,
        // Exactly as typed: a changed character is a wrong password.
        password: text(cells[2]),
        note: text(cells[3]).trim(),
      });
    });
  }
  return rows;
}

type AccountOutcome = "create" | "exists" | "password_conflict" | "no_password";

interface AccountPlan {
  email: string;
  rows: number[];
  password: string | null;
  outcome: AccountOutcome;
  notes: string[];
}

function planAccounts(rows: SheetRow[], existing: Set<string>): AccountPlan[] {
  const byEmail = new Map<string, SheetRow[]>();
  for (const row of rows) byEmail.set(row.email, [...(byEmail.get(row.email) ?? []), row]);

  return [...byEmail.entries()].map(([email, group]) => {
    const passwords = [...new Set(group.map((row) => row.password).filter((p) => p.trim() !== ""))];
    const outcome: AccountOutcome = existing.has(email)
      ? "exists"
      : passwords.length === 0
        ? "no_password"
        : passwords.length > 1
          ? "password_conflict"
          : "create";
    return {
      email,
      rows: group.map((row) => row.row),
      password: passwords.length === 1 ? passwords[0]! : null,
      outcome,
      notes: [...new Set(group.map((row) => row.note).filter((n) => n !== ""))],
    };
  });
}

type LinkOutcome =
  | "link"
  | "already_linked"
  | "on_other_account"
  | "inactive"
  | "ambiguous"
  | "no_match"
  | "teacher_on_two_accounts"
  | "account_not_created";

interface LinkPlan {
  row: number;
  sheetName: string;
  fragment: string;
  email: string;
  outcome: LinkOutcome;
  teacher: RosterTeacher | null;
  candidates: RosterTeacher[];
}

function planLinks(
  rows: SheetRow[],
  roster: RosterTeacher[],
  accountIdByEmail: Map<string, string>,
  creatable: Set<string>,
): LinkPlan[] {
  const plans: LinkPlan[] = [];
  for (const row of rows) {
    for (const fragment of nameFragments(row.name)) {
      const candidates = candidatesFor(fragment, roster);
      const base = { row: row.row, sheetName: row.name, fragment, email: row.email, candidates };
      if (candidates.length === 0) {
        plans.push({ ...base, outcome: "no_match", teacher: null });
        continue;
      }
      if (candidates.length > 1) {
        plans.push({ ...base, outcome: "ambiguous", teacher: null });
        continue;
      }
      const teacher = candidates[0]!;
      const accountId = accountIdByEmail.get(row.email) ?? null;
      let outcome: LinkOutcome;
      if (!teacher.active) outcome = "inactive";
      else if (accountId !== null && teacher.classroomAccountId === accountId) outcome = "already_linked";
      else if (teacher.classroomAccountId !== null) outcome = "on_other_account";
      else if (accountId === null && !creatable.has(row.email)) outcome = "account_not_created";
      else outcome = "link";
      plans.push({ ...base, outcome, teacher });
    }
  }

  // One teacher, one account: a teacher the sheet puts on two e-mails is left to a person.
  const emailsByTeacher = new Map<string, Set<string>>();
  for (const plan of plans) {
    if (plan.outcome !== "link" || !plan.teacher) continue;
    emailsByTeacher.set(plan.teacher.id, (emailsByTeacher.get(plan.teacher.id) ?? new Set()).add(plan.email));
  }
  for (const plan of plans) {
    if (plan.outcome === "link" && plan.teacher && emailsByTeacher.get(plan.teacher.id)!.size > 1) {
      plan.outcome = "teacher_on_two_accounts";
    }
  }
  return plans;
}

async function loadRoster(db: Db): Promise<RosterTeacher[]> {
  const rows = await db
    .select({
      id: teachers.id,
      firstName: teachers.firstName,
      lastName: teachers.lastName,
      status: teachers.status,
      classroomAccountId: teachers.classroomAccountId,
    })
    .from(teachers)
    .where(and(isNull(teachers.deletedAt), eq(teachers.isDemo, false)));
  return rows.map((row) => ({
    id: row.id,
    name: `${row.firstName} ${row.lastName}`,
    active: row.status === "active",
    classroomAccountId: row.classroomAccountId,
  }));
}

async function loadLiveAccounts(db: Db): Promise<{ id: string; email: string; passwordCiphertext: string }[]> {
  return db
    .select({ id: classroomAccounts.id, email: classroomAccounts.email, passwordCiphertext: classroomAccounts.passwordCiphertext })
    .from(classroomAccounts)
    .where(isNull(classroomAccounts.deletedAt));
}

/**
 * Proves the secret in this environment is the API's, before anything is
 * sealed with it: it must open a password already stored, or else an MFA
 * recovery-code set (sealed with the same secret). Prints nothing it opens.
 */
async function assertSecretMatches(db: Db, secret: string, cipher: AesGcmCredentialCipher, sealed: string[]): Promise<string> {
  if (sealed.length > 0) {
    cipher.open(sealed[0]!);
    return "opened a stored Classroom password";
  }
  const result = await db.execute<{ backup_codes: string }>(
    sql`select "backupCodes" as backup_codes from "twoFactor" where "backupCodes" is not null limit 1`,
  );
  const row = result.rows[0];
  if (!row) throw new Error("Nothing sealed to check BETTER_AUTH_SECRET against — refusing to write passwords.");
  await recoveryCodeCipher(secret).decrypt(row.backup_codes);
  return "opened an MFA recovery-code set";
}

async function resolveActor(db: Db, email: string): Promise<string> {
  const result = await db.execute<{ id: string; role: string }>(
    sql`select id, role from "user" where lower(email) = lower(${email}) and "deletedAt" is null and coalesce(banned, false) = false`,
  );
  const row = result.rows[0];
  if (!row) throw new Error(`No live account for --actor-email.`);
  if (row.role === "student" || row.role === "guardian" || row.role === "teacher") {
    throw new Error("--actor-email must be a staff account.");
  }
  return row.id;
}

function writeReports(out: string, accounts: AccountPlan[], links: LinkPlan[]): void {
  mkdirSync(out, { recursive: true });
  const line = (cells: unknown[]) => cells.map(csvCell).join(",");
  writeFileSync(
    path.join(out, "classroom-accounts.csv"),
    [
      line(["email", "outcome", "sheet_rows", "teacher_rows", "notes"]),
      ...accounts.map((a) => line([a.email, a.outcome, a.rows.join(" "), a.rows.length, a.notes.join(" | ")])),
    ].join("\n") + "\n",
  );
  writeFileSync(
    path.join(out, "classroom-links.csv"),
    [
      line(["sheet_row", "sheet_name", "fragment", "email", "outcome", "teacher_id", "teacher_name", "candidates"]),
      ...links.map((l) =>
        line([
          l.row,
          l.sheetName,
          l.fragment,
          l.email,
          l.outcome,
          l.teacher?.id ?? "",
          l.teacher?.name ?? "",
          l.outcome === "ambiguous" ? l.candidates.map((c) => c.name).join(" | ") : "",
        ]),
      ),
    ].join("\n") + "\n",
  );
}

/**
 * One CSV cell, neutralized against formulas (CLAUDE.md §8): the names come
 * from a spreadsheet anyone on the team typed into.
 */
function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function count<T extends string>(values: T[]): Record<string, number> {
  return values.reduce<Record<string, number>>((acc, value) => ({ ...acc, [value]: (acc[value] ?? 0) + 1 }), {});
}

async function main() {
  const args = parseArgs();
  const databaseUrl = process.env.DATABASE_URL;
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!databaseUrl || !secret) throw new Error("DATABASE_URL and BETTER_AUTH_SECRET must be set.");
  const production = process.env.NODE_ENV === "production";

  if (args.commit && production && process.env.I_UNDERSTAND_THIS_WRITES_PRODUCTION !== "1") {
    console.error("Refusing to --commit against production without I_UNDERSTAND_THIS_WRITES_PRODUCTION=1.");
    process.exit(1);
  }
  if (args.commit && !args.actorEmail) {
    console.error("--commit needs --actor-email: every write is an audit line with a person on it.");
    process.exit(1);
  }

  // Only the connection string is read: the rest of the API's config is not needed here.
  const db = createDb({ DATABASE_URL: databaseUrl } as Config);
  const cipher = new AesGcmCredentialCipher(secret);

  const rows = await readRows(args.file);
  const live = await loadLiveAccounts(db);
  const existing = new Set(live.map((a) => a.email.toLowerCase()));
  const accounts = planAccounts(rows, existing);
  const creatable = new Set(accounts.filter((a) => a.outcome === "create").map((a) => a.email));
  const roster = await loadRoster(db);
  const accountIdByEmail = new Map(live.map((a) => [a.email.toLowerCase(), a.id]));
  const links = planLinks(rows, roster, accountIdByEmail, creatable);

  const linksPerAccount = count(links.filter((l) => l.outcome === "link" || l.outcome === "already_linked").map((l) => l.email));
  const busiest = Math.max(0, ...Object.values(linksPerAccount));

  writeReports(args.out, accounts, links);
  console.log(`Environment: ${production ? "production" : "not production"} · ${args.commit ? "COMMIT" : "dry run"}`);
  console.log(`Sheet rows with an e-mail: ${rows.length} · accounts: ${accounts.length} · teachers on file: ${roster.length}`);
  console.log("Accounts:", count(accounts.map((a) => a.outcome)));
  console.log("Teacher links:", count(links.map((l) => l.outcome)));
  console.log(`Most teachers to link on one account: ${busiest}`);
  console.log(`Reports written to ${args.out} (no passwords in them).`);

  if (!args.commit) {
    console.log("Dry run: nothing written.");
    process.exit(0);
  }

  console.log(`Secret check: ${await assertSecretMatches(db, secret, cipher, live.map((a) => a.passwordCiphertext))}.`);
  const actorId = await resolveActor(db, args.actorEmail!);
  const auditLog = new DrizzleAuditLogRepository(db);
  const settingsRepository = new DrizzlePlatformSettingsRepository(db);

  const settings = await settingsRepository.get();
  const wantedCap = args.maxTeachers ?? settings.classroomAccountMaxTeachers;
  if (wantedCap !== settings.classroomAccountMaxTeachers) {
    await new UpdatePlatformSettingsUseCase(settingsRepository).run({
      actorId,
      changes: { classroomAccountMaxTeachers: wantedCap },
    });
    console.log(`Per-account cap: ${settings.classroomAccountMaxTeachers} → ${wantedCap}.`);
  }

  const accountRepository = new DrizzleClassroomAccountRepository(db);
  const create = new CreateClassroomAccountUseCase(accountRepository, cipher, auditLog);
  let created = 0;
  for (const account of accounts.filter((a) => a.outcome === "create")) {
    const saved = await create.run({
      actorId,
      account: { email: account.email, password: account.password! },
      // The acknowledgement was given by the coordination in the thread that
      // asked for this load (OOC-221): the passwords are theirs to keep in step.
      responsibilityAcknowledged: true,
    });
    accountIdByEmail.set(account.email, saved.id);
    created += 1;
  }
  console.log(`Accounts created: ${created}.`);

  const teacherRepository = new DrizzleTeacherRepository(db);
  const linked: string[] = [];
  const failed: { row: number; reason: string }[] = [];
  for (const plan of links.filter((l) => l.outcome === "link")) {
    const accountId = accountIdByEmail.get(plan.email);
    const teacher: Teacher | null = await teacherRepository.findById(plan.teacher!.id);
    if (!accountId || !teacher || !teacher.isActive || teacher.classroomAccountId !== null) {
      failed.push({ row: plan.row, reason: "changed_since_preview" });
      continue;
    }
    teacher.assignClassroomAccount(accountId);
    try {
      // The same write the teacher file does: the seat cap is held under the account's lock.
      const saved = await teacherRepository.update(teacher, { maxTeachers: wantedCap });
      await auditLog.append({
        actorId,
        action: "teacher.updated",
        targetId: teacher.id,
        metadata: { fields: ["classroomAccountId"] },
        at: saved.updatedAt,
      });
      linked.push(teacher.id);
    } catch (error) {
      failed.push({ row: plan.row, reason: error instanceof Error ? error.constructor.name : "unknown" });
    }
  }
  console.log(`Teachers linked: ${linked.length}.`);
  if (failed.length > 0) console.log("Not linked:", failed);
  process.exit(0);
}

main().catch((error: unknown) => {
  // The message only: an error from the driver can quote the connection string.
  console.error(error instanceof Error ? `${error.constructor.name}: ${error.message.replace(/postgres(ql)?:\/\/\S+/g, "<database url>")}` : "Unknown error");
  process.exit(1);
});
