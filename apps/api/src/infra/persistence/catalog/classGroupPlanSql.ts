import { sql, type SQL } from "drizzle-orm";

/**
 * The plans a class group sells (OOC-219, `class_group_plans`, 0098), written
 * once for every reader: the catalog lists, the sibling grouping of the
 * checkout and the backoffice pickers (`classGroupOfferKey`), and the refusal
 * of a plan the class group does not sell (checkout, manual enrollment, move).
 *
 * No row = every live plan of the course — the class groups opened before the
 * choice existed sell what they always sold.
 *
 * Correlated pieces carry explicit names, as in `classGroupModuleSql.ts`: an
 * unqualified `"id"` inside a subquery binds to the subquery's own table.
 */

/** The outer `class_groups` row. */
const OUTER_CLASS_GROUP = sql`"class_groups"."id"`;

function planIdsOf(classGroupId: SQL): SQL<string[]> {
  return sql<string[]>`coalesce((
    select array_agg(cgp.plan_id::text order by cgp.plan_id::text)
    from "class_group_plans" cgp
    where cgp.class_group_id = ${classGroupId}
  ), '{}'::text[])`;
}

/** The outer class group's selection, sorted; empty = every plan of its course. */
export function outerClassGroupPlanIds(): SQL<string[]> {
  return planIdsOf(OUTER_CLASS_GROUP);
}

/** The selection of a class group named by id. */
export function classGroupPlanIdsOf(classGroupId: string): SQL<string[]> {
  return planIdsOf(sql`${classGroupId}::uuid`);
}

/**
 * Whether the class group sells the plan: it picked none (all of them), or it
 * picked this one. Retired plans are the caller's business — a plan's own
 * read already leaves them out.
 */
export function classGroupSellsPlanSql(classGroupId: SQL | string, planId: SQL | string): SQL<boolean> {
  const group = typeof classGroupId === "string" ? sql`${classGroupId}::uuid` : classGroupId;
  const plan = typeof planId === "string" ? sql`${planId}::uuid` : planId;
  return sql<boolean>`(
    not exists (select 1 from "class_group_plans" cgp where cgp.class_group_id = ${group})
    or exists (select 1 from "class_group_plans" cgp where cgp.class_group_id = ${group} and cgp.plan_id = ${plan})
  )`;
}

/** The same, for the outer `class_groups` row. */
export function outerClassGroupSellsPlan(planId: SQL | string): SQL<boolean> {
  return classGroupSellsPlanSql(OUTER_CLASS_GROUP, planId);
}
