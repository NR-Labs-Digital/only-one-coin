import { parseClassLink, safeClassroomLinks, safeMeetUrl, type ClassroomLink } from '@/lib/backoffice/class-links'

/**
 * The doors of one class, as the docente screens draw them: the Meet leads
 * (it is where the class happens), the Classroom and the module's material
 * beside it. A link coordination never pasted — or one that is not the Google
 * host it claims — is no door at all; without a Meet the main button opens
 * the class group page instead of sitting dead.
 */
export interface ClassDoorsInput {
  meetUrl: string | null
  classroomLinks: readonly ClassroomLink[]
  materialUrl: string | null
  /** The module the run teaches — picks its Classroom; null = unset or full course. */
  module: number | null
  /**
   * The class group's page in the portal — the main button without a Meet.
   * Null where that page is already open or already linked (the class page,
   * a card whose title opens it): no button leading where the reader is.
   */
  classPath: string | null
}

export interface ClassDoorsResult {
  primary: { kind: 'meet' | 'open_class'; href: string } | null
  classroom: string | null
  material: string | null
}

export function classDoors(input: ClassDoorsInput): ClassDoorsResult {
  const meet = safeMeetUrl(input.meetUrl)
  const classrooms = safeClassroomLinks(input.classroomLinks)
  const classroom =
    classrooms.find((link) => input.module !== null && link.module === input.module) ?? classrooms[0] ?? null
  return {
    primary: meet
      ? { kind: 'meet', href: meet }
      : input.classPath
        ? { kind: 'open_class', href: input.classPath }
        : null,
    classroom: classroom?.url ?? null,
    material: input.materialUrl ? parseClassLink(input.materialUrl, 'drive') || null : null,
  }
}
