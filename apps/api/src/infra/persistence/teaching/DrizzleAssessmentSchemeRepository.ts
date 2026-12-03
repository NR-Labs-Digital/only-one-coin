import type { AssessmentScheme, GradeAssessment, IAssessmentSchemeRepository } from "@ooc/domain";
import { assessmentSchemes, classGroups, courses } from "@ooc/db";
import { asc, eq } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";

type SchemeRow = typeof assessmentSchemes.$inferSelect;

function schemeOf(row: SchemeRow): AssessmentScheme {
  return { id: row.id, key: row.key, name: row.name, exams: row.exams };
}

/**
 * The assessment schemes (OOC-181, `0095`): append-only rows, so a scheme read
 * once never changes — a grade keeps pointing at the one it was computed with.
 */
export class DrizzleAssessmentSchemeRepository implements IAssessmentSchemeRepository {
  constructor(private readonly db: Db) {}

  async list(): Promise<AssessmentScheme[]> {
    const rows = await this.db.select().from(assessmentSchemes).orderBy(asc(assessmentSchemes.createdAt), asc(assessmentSchemes.key));
    return rows.map(schemeOf);
  }

  async byId(id: string): Promise<AssessmentScheme | null> {
    const [row] = await this.db.select().from(assessmentSchemes).where(eq(assessmentSchemes.id, id)).limit(1);
    return row ? schemeOf(row) : null;
  }

  async ofClassGroup(classGroupId: string): Promise<GradeAssessment | null> {
    const [row] = await this.db
      .select({ scheme: assessmentSchemes, intensive: courses.intensive })
      .from(classGroups)
      .innerJoin(courses, eq(courses.id, classGroups.courseId))
      .innerJoin(assessmentSchemes, eq(assessmentSchemes.id, courses.assessmentSchemeId))
      .where(eq(classGroups.id, classGroupId))
      .limit(1);
    return row ? { scheme: schemeOf(row.scheme), intensive: row.intensive } : null;
  }
}
