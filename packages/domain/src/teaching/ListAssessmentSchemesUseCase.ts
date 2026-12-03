import { BaseUseCase } from "../shared/base/BaseUseCase.js";
import type { AssessmentScheme, IAssessmentSchemeRepository } from "./assessment.js";

/** Every assessment scheme (OOC-181) — the course form's list, with each exam to show what it means. */
export class ListAssessmentSchemesUseCase extends BaseUseCase<void, AssessmentScheme[]> {
  constructor(private readonly assessments: IAssessmentSchemeRepository) {
    super();
  }

  async run(): Promise<AssessmentScheme[]> {
    return this.assessments.list();
  }
}
