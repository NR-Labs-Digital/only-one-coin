import { z } from "zod";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";
import { container } from "@/container.js";

/**
 * How many class groups are almost full right now (OOC-216): the count beside
 * Académico in the menu. Declared with the alert's own permission — whoever
 * is e-mailed when a class group crosses the threshold is who sees the count;
 * the badge on the list itself is `catalog.view`.
 */
export const countAlmostFullClassGroupsRoute = RouteBuilder.get("/catalog/class-groups/almost-full")
  .docs({
    tags: ["Catalog"],
    summary: "Count the almost-full class groups",
    description:
      "Enrolling or running, not retired, not a demo, holding at least class_group_almost_full_percent of the capacity.",
  })
  .can("catalog.almost_full_alerts")
  .response(200, z.object({ count: z.number().int() }))
  .handler(async (_request, reply) => {
    reply.status(200).send({ count: await container.queries.countAlmostFullClassGroups.run() });
  });
