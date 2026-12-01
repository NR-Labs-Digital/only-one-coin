import type { AssignableModuleRun, AssignableRunFilter, StaffAccountRef } from "../Assignment.js";

/** Where supervision assignments (OOC-169) live. A change carries its audit entry in the same transaction. */
export interface ISupervisionAssignmentRepository {
  /** Live staff accounts: not a student or guardian, not banned, not erased, not a demo teacher's. */
  staffAccounts(): Promise<StaffAccountRef[]>;
  staffAccount(userId: string): Promise<StaffAccountRef | null>;
  /** Assignable runs with their live supervisors, newest period first, then code and module. */
  assignableRuns(filter: AssignableRunFilter): Promise<{ items: AssignableModuleRun[]; total: number }>;
  /** Of these ids, the ones assignable now. */
  assignableRunIds(ids: string[]): Promise<Set<string>>;
  /**
   * Adds the missing live rows and retires the live ones to remove, in one
   * transaction with one `supervision.assignment.changed` entry when anything
   * changed. Idempotent: returns only what actually changed.
   */
  change(input: {
    actorId: string;
    supervisorUserId: string;
    add: string[];
    remove: string[];
  }): Promise<{ added: string[]; removed: string[] }>;
}
