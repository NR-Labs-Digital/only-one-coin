import { z } from "zod";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";
import { container } from "@/container.js";
import { AssessmentSchemeSchema, serializeScheme } from "./OwnClassGroupGradesRoutes.js";

// The assessment schemes (OOC-181): the course form's list, each with its
// exams so the screen can say what choosing it means. Read by whoever reads
// the catalog, like the course itself.
export const listAssessmentSchemesRoute = RouteBuilder.get("/assessment-schemes")
  .docs({
    tags: ["Catalog"],
    summary: "List the assessment schemes a course may grade by",
    description: "Each scheme with its exams, the score range the teacher types and how a score turns into points.",
  })
  .can("catalog.view")
  .response(200, z.object({ items: z.array(AssessmentSchemeSchema) }))
  .handler(async (_request, reply) => {
    const schemes = await container.useCases.teaching.listAssessmentSchemes.run();
    reply.status(200).send({ items: schemes.map(serializeScheme) });
  });
