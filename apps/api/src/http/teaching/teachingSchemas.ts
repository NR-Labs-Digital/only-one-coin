import { ClassGroupStatusSchema, type TeachingClassGroup } from "@ooc/domain";
import { z } from "zod";
import { ClassroomLinkSchema, WeeklySlotSchema } from "@/http/catalog/CatalogSchemas.js";

/**
 * A class group as the docente portal reads it. `teacherId` stays behind: it
 * is the check, not something the screen needs — the teacher is the reader.
 * So do the seats (capacity, taken): how full a class group is, is sales and
 * coordination's business, not the teacher's (30/11/2026) — the teacher reads
 * the roster of their own run.
 */
export const TeachingClassGroupSchema = z.object({
  id: z.string().uuid(),
  code: z.string(),
  courseName: z.string(),
  language: z.string(),
  academicPeriodName: z.string(),
  slots: z.array(WeeklySlotSchema),
  /** ISO 8601, UTC — rendered in America/Lima by the screen. */
  startsOn: z.string().datetime().nullable(),
  endsOn: z.string().datetime().nullable(),
  /** Confirmed seats in this module run — the roster's size, not the class group's seats. */
  students: z.number().int(),
  status: ClassGroupStatusSchema,
  /** One Classroom per module it teaches (OOC-144), in order; empty = coordination has not pasted one yet. */
  classroomLinks: z.array(ClassroomLinkSchema),
  /** The run's Google Meet (OOC-159); null = coordination has not pasted one yet. */
  meetUrl: z.string().nullable(),
  /** Which of the course's modules it teaches (OOC-100); null = coordination has not set it. */
  module: z.number().int().nullable(),
  /** That module's material, from the course (OOC-100); null = nothing to open. */
  moduleMaterialUrl: z.string().nullable(),
  /** Teaches every module of the course (OOC-130); `module` is null then. */
  fullCourse: z.boolean(),
  /** Every module's material of the course, in order, on every run (OOC-194); empty = no material. */
  courseMaterialUrls: z.array(z.string()),
});

export function serializeTeachingClassGroup(group: TeachingClassGroup): z.infer<typeof TeachingClassGroupSchema> {
  return {
    id: group.id,
    code: group.code,
    courseName: group.courseName,
    language: group.language,
    academicPeriodName: group.academicPeriodName,
    slots: group.slots,
    startsOn: group.startsOn?.toISOString() ?? null,
    endsOn: group.endsOn?.toISOString() ?? null,
    students: group.students,
    status: group.status,
    classroomLinks: group.classroomLinks,
    meetUrl: group.meetUrl,
    module: group.module,
    moduleMaterialUrl: group.moduleMaterialUrl,
    fullCourse: group.fullCourse,
    courseMaterialUrls: group.courseMaterialUrls,
  };
}
