import { ClassGroupPlanUnavailableError } from "./errors.js";
import type { IPlanRepository } from "./ports/IPlanRepository.js";

/**
 * Every plan a class group is set to sell (OOC-219) must be a live plan of its
 * course. Checked when the selection is written — a plan retired later simply
 * stops being offered, it does not make the class group invalid.
 */
export async function assertPlansOfCourse(
  plans: IPlanRepository,
  planIds: readonly string[] | undefined,
  courseId: string,
): Promise<void> {
  if (!planIds || planIds.length === 0) return;
  const live = new Set(
    (await plans.listByCourse(courseId)).filter((plan) => !plan.isDeleted).map((plan) => plan.id),
  );
  if (planIds.some((id) => !live.has(id))) throw new ClassGroupPlanUnavailableError();
}
