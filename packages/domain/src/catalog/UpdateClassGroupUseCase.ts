import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import type { IAuditLogRepository } from "../identity/ports/IAuditLogRepository.js";
import { assertModuleOfCourse, type ClassGroup, type UpdateClassGroupDTO } from "./ClassGroup.js";
import { CatalogClassGroupNotFoundError, CourseNotFoundError } from "./errors.js";
import type { IClassGroupRepository } from "./ports/IClassGroupRepository.js";
import type { ICourseRepository } from "./ports/ICourseRepository.js";
import type { ITeacherRepository } from "../teacher/TeacherRepository.js";
import { assertAssignableTeacher } from "./assignableTeacher.js";
import { assertPlansOfCourse } from "./classGroupPlans.js";
import type { IPlanRepository } from "./ports/IPlanRepository.js";

export interface UpdateClassGroupInput {
  actorId: string;
  id: string;
  patch: UpdateClassGroupDTO;
}

/**
 * Edits a class group's own fields — course, capacity, dates, window and the
 * plans it sells (OOC-219; a new course without a new selection clears it,
 * `ClassGroup.update`). A module
 * run's teacher, schedule and Classroom are edited on the run
 * (`UpdateClassGroupModuleUseCase`, OOC-156). Capacity under the seats taken
 * is refused by the repository's conditional UPDATE, not here — the seats move
 * under us.
 */
export class UpdateClassGroupUseCase extends BaseUseCase<UpdateClassGroupInput, ClassGroup> {
  constructor(
    private readonly courses: ICourseRepository,
    private readonly classGroups: IClassGroupRepository,
    private readonly teachers: ITeacherRepository,
    private readonly auditLog: IAuditLogRepository,
    private readonly plans: IPlanRepository,
  ) {
    super();
  }

  async run(input: UpdateClassGroupInput): Promise<ClassGroup> {
    const group = await this.classGroups.findById(input.id);
    if (!group || group.isDeleted) throw new CatalogClassGroupNotFoundError();

    // Every run carried onto another course must teach one of its modules,
    // and its teacher must teach its language (OOC-80, OOC-100) — the course
    // only changes on an empty draft, so nobody is left mid-cycle by this.
    if (input.patch.courseId !== undefined && input.patch.courseId !== group.courseId) {
      const course = await this.courses.findById(input.patch.courseId);
      if (!course || course.isDeleted) throw new CourseNotFoundError();
      for (const run of group.modules) {
        assertModuleOfCourse(run.module, course.modules);
        if (run.teacherId !== null) await assertAssignableTeacher(this.teachers, run.teacherId, course.language);
      }
    }

    // Checked against the course it will have: a selection sent with a course
    // change is the new course's plans.
    await assertPlansOfCourse(this.plans, input.patch.planIds, input.patch.courseId ?? group.courseId);

    const changed = group.update(input.patch);
    if (changed.length === 0) return group;

    const saved = await this.classGroups.update(group);

    await this.auditLog.append({
      actorId: input.actorId,
      action: "catalog.class_group.updated",
      targetId: group.id,
      metadata: { fields: changed },
      at: saved.updatedAt,
    });

    return saved;
  }
}
