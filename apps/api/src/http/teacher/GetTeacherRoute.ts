import { TeacherNotFoundError } from "@ooc/domain";
import { RouteBuilder } from "@/shared/http/RouteBuilder.js";
import { ErrorResponseSchema } from "@/shared/http/ErrorResponseSchema.js";
import { container } from "@/container.js";
import { serializeTeacherDetail, TeacherDetailResponseSchema, TeacherParamsSchema } from "./teacherSchemas.js";

/**
 * A `teacher` reaches only the file linked to their own account (OOC-79):
 * the id in the URL is compared against the one derived from the session,
 * never trusted by itself (CLAUDE.md §8, anti-IDOR). Another file answers 404,
 * the same as one that does not exist.
 *
 * The teacher reads their own file without its class groups or its load (30/11/2026):
 * that list is coordination's — every status, seats and capacity, the other
 * runs' teachers. The teacher's own runs come from `/teaching/*`, scoped to
 * what is running or finished and with no seats.
 */
export const getTeacherRoute = RouteBuilder.get("/teachers/:teacherId")
  .docs({
    tags: ["Teachers"],
    summary: "One teacher's file",
    description: "Contact, languages, the declared week, the current contract and the class groups allocated to them.",
  })
  .can("teachers.view_file")
  .params(TeacherParamsSchema)
  .response(200, TeacherDetailResponseSchema)
  .response(400, ErrorResponseSchema)
  .response(404, ErrorResponseSchema)
  .handler(async (request, reply) => {
    const user = request.currentUser!;
    const ownFile = user.role === "teacher";
    if (ownFile) {
      const own = await container.repositories.teacher.findByUserId(user.id);
      if (own?.id !== request.params.teacherId) throw new TeacherNotFoundError();
    }

    const [teacher, settings] = await Promise.all([
      container.queries.getTeacher.run(request.params.teacherId),
      container.repositories.platformSettings.get(),
    ]);
    if (!teacher) throw new TeacherNotFoundError();

    const detail = serializeTeacherDetail(teacher);
    reply.status(200).send({
      ...detail,
      classGroups: ownFile ? [] : detail.classGroups,
      // The load counts enrolling class groups and reserved seats — the same
      // coordination data, so the teacher's own read gets none of it.
      ...(ownFile ? { activeClassGroups: 0, studentCount: 0 } : {}),
      contractAlertDays: settings.contractAlertDays,
    });
  });
