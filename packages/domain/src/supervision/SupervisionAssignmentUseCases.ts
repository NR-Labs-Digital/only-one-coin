import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import { blockWindow } from "./agenda.js";
import type { AssignableModuleRun, AssignableRunFilter, CanSupervise, StaffAccountRef } from "./Assignment.js";
import { SupervisionModuleRunNotAssignableError, SupervisionSupervisorNotEligibleError } from "./errors.js";
import type { ISupervisionAssignmentRepository } from "./ports/ISupervisionAssignmentRepository.js";

/**
 * Assigning module runs to supervisors (OOC-169). Who may call each is the
 * route's permission (`supervision.assign`); who may be assigned is the
 * cargo's `supervision.record_own`, asked through `canSupervise`.
 */

/** The accounts coordination may assign, by name. */
export class ListSupervisorsUseCase extends BaseUseCase<void, StaffAccountRef[]> {
  constructor(
    private readonly assignments: ISupervisionAssignmentRepository,
    private readonly canSupervise: CanSupervise,
  ) {
    super();
  }

  async run(): Promise<StaffAccountRef[]> {
    const accounts = await this.assignments.staffAccounts();
    return accounts.filter((account) => this.canSupervise(account)).sort((a, b) => a.name.localeCompare(b.name, "es"));
  }
}

export type ListAssignableRunsInput = Omit<AssignableRunFilter, "block"> & {
  /** A supervision block (`HH:MM`); one that is not among the blocks matches nothing. */
  block?: string;
};

/**
 * The assignable runs, each supervisor marked by whether her cargo still
 * records — and the supervision blocks, which the board filters by.
 */
export class ListAssignableRunsUseCase extends BaseUseCase<
  ListAssignableRunsInput,
  { items: AssignableModuleRun[]; total: number; blocks: string[] }
> {
  constructor(
    private readonly assignments: ISupervisionAssignmentRepository,
    private readonly canSupervise: CanSupervise,
    private readonly blocksOf: () => Promise<string[]>,
  ) {
    super();
  }

  async run(input: ListAssignableRunsInput): Promise<{ items: AssignableModuleRun[]; total: number; blocks: string[] }> {
    const blocks = await this.blocksOf();
    const { block, ...rest } = input;
    const window = block === undefined ? undefined : blockWindow(blocks, block);
    if (window === null) return { items: [], total: 0, blocks };
    const result = await this.assignments.assignableRuns({ ...rest, ...(window === undefined ? {} : { block: window }) });
    return {
      blocks,
      total: result.total,
      items: result.items.map((run) => ({
        ...run,
        supervisors: run.supervisors.map((supervisor) => ({
          ...supervisor,
          eligible: supervisor.active && this.canSupervise(supervisor),
        })),
      })),
    };
  }
}

export interface ChangeSupervisionAssignmentsInput {
  actorId: string;
  supervisorUserId: string;
  add: string[];
  remove: string[];
}

/**
 * Assigns and takes back runs for one supervisor. Adding checks the
 * supervisor and every run; removing never does — a run that closed, or a
 * supervisor who lost the cargo, can still be taken off.
 */
export class ChangeSupervisionAssignmentsUseCase extends BaseUseCase<
  ChangeSupervisionAssignmentsInput,
  { added: string[]; removed: string[] }
> {
  constructor(
    private readonly assignments: ISupervisionAssignmentRepository,
    private readonly canSupervise: CanSupervise,
  ) {
    super();
  }

  async run(input: ChangeSupervisionAssignmentsInput): Promise<{ added: string[]; removed: string[] }> {
    if (input.add.length > 0) {
      const account = await this.assignments.staffAccount(input.supervisorUserId);
      if (!account || !this.canSupervise(account)) throw new SupervisionSupervisorNotEligibleError();
      const assignable = await this.assignments.assignableRunIds(input.add);
      if (input.add.some((id) => !assignable.has(id))) throw new SupervisionModuleRunNotAssignableError();
    }
    return this.assignments.change(input);
  }
}
