import { classGroups, courses, planPrices, plans } from "@ooc/db";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { missingModuleMaterials, type LandingCourseKey } from "@ooc/domain";
import type { Db } from "@/infra/db/client.js";

export interface CourseListItem {
  id: string;
  name: string;
  language: string;
  languageId: string | null;
  level: string;
  summary: string;
  minAge: number;
  modules: number;
  /** One material slot per module, in order (OOC-94), blank where no link was filed yet (OOC-197). Empty on a course that predates it. */
  moduleMaterials: string[];
  /** The course lacks a link for some module — the backoffice flags it, it still sells. */
  missingModuleMaterials: boolean;
  totalHours: number;
  certificateRule: "automatic" | "exam_required";
  allowsFreeze: boolean;
  allowsTransfer: boolean;
  allowsEnrollmentTransfer: boolean;
  /** The assessment scheme the module's grade is made from (OOC-181); null = a single final grade. */
  assessmentSchemeId: string | null;
  /** Intensive groups never get DA (OOC-181). */
  intensive: boolean;
  /** A grade was posted by exam on the course: its scheme and intensive flag are fixed. */
  assessmentLocked: boolean;
  /** The landing page whose enroll button opens the checkout on it (OOC-117). */
  landingKey: LandingCourseKey | null;
  /** Not retired. The backoffice lists both — taking a course off the shelf is reversible. */
  active: boolean;
  /** Class groups opened on it that are not retired themselves. */
  classGroupCount: number;
  /** Plans on it that are not retired. */
  planCount: number;
  /**
   * At least one live plan has a price already in force — the same rule
   * GetPublicCatalogQuery applies. Without it the course never reaches
   * /enrollment, however many class groups are enrolling.
   */
  hasPriceInForce: boolean;
  /**
   * The live plans, oldest first, with the price in force now (null when none
   * is yet) — what the class group form offers to pick from (OOC-219).
   */
  livePlans: CoursePlanOption[];
}

export interface CoursePlanOption {
  id: string;
  name: string;
  billing: "package" | "monthly";
  amountCents: number | null;
}

export interface CourseCounts {
  classGroupCount: number;
  planCount: number;
  hasPriceInForce: boolean;
  assessmentLocked: boolean;
  livePlans: CoursePlanOption[];
}

/** The course's live plans with today's price, as JSON (correlated to the outer "courses"). */
export const courseLivePlans = sql<CoursePlanOption[]>`coalesce((
  select json_agg(json_build_object(
    'id', lp.id,
    'name', lp.name,
    'billing', lp.billing,
    'amountCents', (
      select lpp.amount_cents from "plan_prices" lpp
      where lpp.plan_id = lp.id and lpp.valid_from <= now()
      order by lpp.valid_from desc, lpp.created_at desc limit 1
    )
  ) order by lp.created_at, lp.id)
  from "plans" lp where lp.course_id = "courses"."id" and lp.deleted_at is null
), '[]'::json)`;

/** A grade posted by exam on any class group of the course (OOC-181) — it fixes the scheme. */
export const courseAssessmentLocked = sql<boolean>`exists (
  select 1 from "grades" exam_grade
  join "class_groups" exam_group on exam_group.id = exam_grade.class_group_id
  where exam_group.course_id = "courses"."id" and exam_grade.assessment_scheme_id is not null
)`;

/**
 * The backoffice course catalog — retired courses included, flagged. Read-only
 * shaping, so it lives beside the repository and not in the domain (same as
 * ListStudentsQuery).
 */
export class ListCoursesQuery {
  constructor(private readonly db: Db) {}

  async run(): Promise<CourseListItem[]> {
    const rows = await this.db
      .select({
        row: courses,
        classGroupCount: sql<number>`count(${classGroups.id})`.mapWith(Number),
        // Correlated, not joined: a second join would multiply the class group count.
        planCount: sql<number>`(select count(*) from ${plans} p where p.course_id = ${courses.id} and p.deleted_at is null)`.mapWith(Number),
        hasPriceInForce: sql<boolean>`exists (select 1 from ${plans} p join ${planPrices} pp on pp.plan_id = p.id where p.course_id = ${courses.id} and p.deleted_at is null and pp.valid_from <= now())`,
        assessmentLocked: courseAssessmentLocked,
        livePlans: courseLivePlans,
      })
      .from(courses)
      .leftJoin(classGroups, and(eq(classGroups.courseId, courses.id), isNull(classGroups.deletedAt), eq(classGroups.isDemo, false)))
      .groupBy(courses.id)
      .orderBy(asc(courses.language), asc(courses.name));

    return rows.map(({ row, ...counts }) => toCourseListItem(row, counts));
  }
}

export function toCourseListItem(row: typeof courses.$inferSelect, counts: CourseCounts): CourseListItem {
  return {
    id: row.id,
    name: row.name,
    language: row.language,
    languageId: row.languageId,
    level: row.level,
    summary: row.summary,
    minAge: row.minAge,
    modules: row.modules,
    moduleMaterials: row.moduleMaterials,
    missingModuleMaterials: missingModuleMaterials(row.modules, row.moduleMaterials),
    totalHours: row.totalHours,
    certificateRule: row.certificateRule as CourseListItem["certificateRule"],
    allowsFreeze: row.allowsFreeze,
    allowsTransfer: row.allowsTransfer,
    allowsEnrollmentTransfer: row.allowsEnrollmentTransfer,
    assessmentSchemeId: row.assessmentSchemeId,
    intensive: row.intensive,
    landingKey: row.landingKey as LandingCourseKey | null,
    active: row.deletedAt === null,
    ...counts,
  };
}
