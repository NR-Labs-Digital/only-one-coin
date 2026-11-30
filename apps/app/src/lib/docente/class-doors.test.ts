import { describe, expect, it } from 'vitest'
import { classDoors } from './class-doors'

const base = { meetUrl: null, classroomLinks: [], materialUrl: null, module: null, classPath: '/docente/class-groups/x' }

describe('classDoors', () => {
  it('meet leads when pasted', () => {
    expect(classDoors({ ...base, meetUrl: 'https://meet.google.com/abc-defg-hij' }).primary).toEqual({
      kind: 'meet',
      href: 'https://meet.google.com/abc-defg-hij',
    })
  })

  it('primary falls back to open class', () => {
    expect(classDoors(base).primary).toEqual({ kind: 'open_class', href: '/docente/class-groups/x' })
    expect(classDoors({ ...base, meetUrl: 'https://evil.example/meet' }).primary?.kind).toBe('open_class')
  })

  it('drops a non-Google material or classroom link', () => {
    const doors = classDoors({
      ...base,
      classroomLinks: [{ module: 1, url: 'https://x.com' }],
      materialUrl: 'https://x.com',
    })
    expect(doors.classroom).toBeNull()
    expect(doors.material).toBeNull()
  })

  it("picks the Classroom of the run's module, else the first safe one", () => {
    const links = [
      { module: 1, url: 'https://classroom.google.com/c/m1' },
      { module: 2, url: 'https://classroom.google.com/c/m2' },
    ]
    expect(classDoors({ ...base, classroomLinks: links, module: 2 }).classroom).toBe('https://classroom.google.com/c/m2')
    expect(classDoors({ ...base, classroomLinks: links, module: 5 }).classroom).toBe('https://classroom.google.com/c/m1')
  })

  it('keeps a Drive material link', () => {
    expect(classDoors({ ...base, materialUrl: 'https://drive.google.com/drive/folders/m2' }).material).toBe(
      'https://drive.google.com/drive/folders/m2',
    )
  })
  it('has no main button without a Meet when the page itself is the class (no link to itself)', () => {
    expect(classDoors({ ...base, classPath: null }).primary).toBeNull()
    expect(
      classDoors({ ...base, classPath: null, meetUrl: 'https://meet.google.com/abc-defg-hij' }).primary?.kind,
    ).toBe('meet')
  })
})
