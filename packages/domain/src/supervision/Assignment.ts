import type { BlockWindow } from "./agenda.js";
import type { ClassGroupStatus } from "../catalog/ClassGroup.js";
import type { WeeklySlot } from "../catalog/classGroupTeaching.js";
import type { Role } from "../identity/Role.js";

/**
 * Who supervises which module run (OOC-169). Coordination assigns; a
 * supervisor records supervisions only on the runs assigned to her, and her
 * agenda (OOC-172) is built from them. Many supervisors may share a run.
 */

/** A live staff account, as far as its cargo goes. */
export interface StaffAccountRef {
  userId: string;
  name: string;
  email: string;
  role: Role;
  profileId: string | null;
}

export interface AssignedSupervisor {
  userId: string;
  name: string;
  role: Role;
  profileId: string | null;
  /** The account is not blocked nor eliminated. */
  active: boolean;
  /**
   * Whether she can still record: an active account whose cargo holds
   * `supervision.record_own` — set by the use case, never by the repository.
   */
  eligible: boolean;
}

/** A module run coordination may assign: alive, in a class group not closed, retired, erased or demo. */
export interface AssignableModuleRun {
  classGroupModuleId: string;
  classGroupId: string;
  classGroupCode: string;
  classGroupStatus: ClassGroupStatus;
  courseName: string;
  periodId: string;
  periodName: string;
  /** Null until coordination allocates one; the run is supervisable only with a teacher. */
  teacherId: string | null;
  teacherName: string | null;
  module: number | null;
  fullCourse: boolean;
  slots: WeeklySlot[];
  /** Confirmed seats in this run; 0 is shown as "no students". */
  studentCount: number;
  supervisors: AssignedSupervisor[];
}

export interface AssignableRunFilter {
  periodId?: string;
  teacherId?: string;
  /** Only the runs with a live assignment for this supervisor. */
  supervisorUserId?: string;
  /** Only the runs with no live assignment at all. */
  unassigned?: boolean;
  /** Only the runs with a slot in this supervision block — the agenda's rule (`blocksOfSlot`). */
  block?: BlockWindow;
  page: number;
  pageSize: number;
}

/** Whether a cargo holds `supervision.record_own` — the API wires it to the cargo registry. */
export type CanSupervise = (subject: { role: Role; profileId: string | null }) => boolean;
