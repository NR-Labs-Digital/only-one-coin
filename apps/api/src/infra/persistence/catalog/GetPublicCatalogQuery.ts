import { classGroups, courses, planPrices, plans } from "@ooc/db";
import { and, desc, eq, isNull, lte, sql } from "drizzle-orm";
import type { LandingCourseKey } from "@ooc/domain";
import type { Db } from "@/infra/db/client.js";
import { sellableClassGroup } from "./sellableClassGroup.js";
import { entryTeacherName } from "@/infra/persistence/catalog/classGroupTeacherName.js";
import { entryModules } from "@/infra/persistence/catalog/classGroupModuleSql.js";
import { outerClassGroupPlanIds } from "@/infra/persistence/catalog/classGroupPlanSql.js";

export interface PublicCatalogCourse {
  id: string;
  language: string;
  name: string;
  level: string;
  minAge: number;
  modules: number;
  totalHours: number;
  /** Lets `?course=<landing key>` from the static landing find it (OOC-117). */
  landingKey: LandingCourseKey | null;
}

export interface PublicCatalogPlan {
  id: string;
  courseId: string;
  name: string;
  /** OOC-86: a monthly plan's price is the price of one module. */
  billing: "package" | "monthly";
  planPriceId: string;
  amountCents: number;
}

export interface PublicCatalogClassGroup {
  id: string;
  courseId: string;
  code: string;
  teacherName: string;
  slots: unknown;
  startsOn: Date;
  /** Null when the class group has no end date (OOC-218). */
  endsOn: Date | null;
  capacity: number;
  seatsTaken: number;
  /**
   * The plans it sells (OOC-219), as coordination picked them; empty = every
   * plan of the course. Sent as picked, not narrowed to the plans on sale:
   * the checkout groups siblings with it (`classGroupOfferKey`) and must read
   * the same value the seat claim does.
   */
  planIds: string[];
}

export interface PublicCatalog {
  courses: PublicCatalogCourse[];
  plans: PublicCatalogPlan[];
  classGroups: PublicCatalogClassGroup[];
}

/**
 * What `/enrollment` reads before anybody picks anything — no session, no
 * role (public route). Only class groups on sale are offered
 * (`sellableClassGroup`: enrolling, not retired, inside the enrollment
 * window, its period and course not retired) — a draft or closed one is never
 * listed, matching the seat model (CLAUDE.md §5).
 *
 * `languages` (`CatalogLanguage[]` on the frontend) is not a query of its
 * own — there is no `languages` table, only `courses.language` text — the
 * route derives the distinct set from the courses this returns.
 *
 * There is no `courses.is_active` — a course is "live" (returned at all) the
 * same way a class group is: it has to have something to actually offer,
 * here at least one plan with a current price AND at least one open class
 * group, checked once both are already queried below rather than a third
 * round trip. A course failing either is a dead end step 1 would otherwise
 * let somebody pick and then have nothing to sell them.
 */
export class GetPublicCatalogQuery {
  constructor(private readonly db: Db) {}

  async run(): Promise<PublicCatalog> {
    const courseRows = await this.db
      .select({
        id: courses.id,
        language: courses.language,
        name: courses.name,
        level: courses.level,
        minAge: courses.minAge,
        modules: courses.modules,
        totalHours: courses.totalHours,
        landingKey: sql<LandingCourseKey | null>`${courses.landingKey}`,
      })
      // Retired catalog is not offered (CLAUDE.md §6). Filtered on every
      // table this query is *about* — the offer itself — which is all three.
      .from(courses)
      .where(isNull(courses.deletedAt));

    // One row per (plan, current price) — a plan with no price on file
    // (CLAUDE.md §5) is not offered, same as a class group with no seats.
    // Fetched ordered newest-first and deduped in JS by planId, rather than
    // a correlated subquery, to keep "price in force" as the one-line rule
    // it already is in `DrizzlePlanPriceLookup`.
    const allCurrentPrices = await this.db
      .select({
        planId: plans.id,
        courseId: plans.courseId,
        name: plans.name,
        billing: plans.billing,
        planPriceId: planPrices.id,
        amountCents: planPrices.amountCents,
      })
      .from(plans)
      .innerJoin(planPrices, eq(planPrices.planId, plans.id))
      .where(and(isNull(plans.deletedAt), lte(planPrices.validFrom, sql`now()`)))
      .orderBy(desc(planPrices.validFrom));

    const seenPlanIds = new Set<string>();
    const planRows: PublicCatalogPlan[] = [];
    for (const row of allCurrentPrices) {
      if (seenPlanIds.has(row.planId)) continue;
      seenPlanIds.add(row.planId);
      planRows.push({
        id: row.planId,
        courseId: row.courseId,
        name: row.name,
        billing: row.billing === "monthly" ? "monthly" : "package",
        planPriceId: row.planPriceId, amountCents: row.amountCents });
    }

    // The schedule sold is the entry run's — where a new student starts
    // (OOC-156). A class group with no live run has nowhere to put one, so
    // the inner join leaves it out.
    const entry = entryModules(this.db);
    const classGroupResult = await this.db
      .select({
        id: classGroups.id,
        courseId: classGroups.courseId,
        code: classGroups.code,
        teacherName: entryTeacherName,
        slots: entry.slots,
        startsOn: classGroups.startsOn,
        endsOn: classGroups.endsOn,
        capacity: classGroups.capacity,
        // The seats above capacity count as taken (OOC-155): a class group at
        // 30/30 +2 that gets one regular seat back is still full to a
        // reader. Capped at capacity so the checkout never reads a negative
        // number of seats left, and `seats_over` itself never leaves the API.
        seatsTaken: sql<number>`least(${classGroups.capacity}, ${classGroups.seatsTaken} + ${classGroups.seatsOver})`.mapWith(Number),
        planIds: outerClassGroupPlanIds(),
      })
      .from(classGroups)
      .innerJoin(entry, eq(entry.classGroupId, classGroups.id))
      // A retired period or course takes the class group out too — part of
      // sellableClassGroup, the same rule the picker and the claim read.
      .where(sellableClassGroup());

      // A class group whose picked plans are all retired or without a price
      // (OOC-219) has nothing to sell: it is left out like one with no run.
      const offeredPlanIds = new Set(planRows.map((plan) => plan.id));
      const classGroupRows: PublicCatalogClassGroup[] = classGroupResult
        .filter((row) => row.planIds.length === 0 || row.planIds.some((id) => offeredPlanIds.has(id)))
        .map((row) => ({
          ...row,
          // Never null here: sellableClassGroup excludes drafts, and the 0018/0096
          // check forbids a non-draft without a start. The end is optional (OOC-218).
          startsOn: row.startsOn!,
        }));

    const courseIdsWithPrice = new Set(planRows.map((plan) => plan.courseId));
    const courseIdsWithOpenGroup = new Set(classGroupRows.map((group) => group.courseId));
    const liveCourseRows = courseRows.filter(
      (course) => courseIdsWithPrice.has(course.id) && courseIdsWithOpenGroup.has(course.id),
    );
    const liveCourseIds = new Set(liveCourseRows.map((course) => course.id));

    return {
      courses: liveCourseRows,
      plans: planRows.filter((plan) => liveCourseIds.has(plan.courseId)),
      classGroups: classGroupRows.filter((group) => liveCourseIds.has(group.courseId)),
    };
  }
}
