import { describe, expect, it } from 'vitest'
import { supervisorPickerOptions, type AssignableRun } from './supervision-shared'

const run = (supervisors: AssignableRun['supervisors']): AssignableRun => ({
  classGroupModuleId: 'r1',
  classGroupId: 'g1',
  classGroupCode: 'A-00001',
  classGroupStatus: 'in_progress',
  courseName: 'Inglés',
  periodId: 'p1',
  periodName: '2026-II',
  teacherId: null,
  teacherName: null,
  module: 1,
  fullCourse: false,
  slots: [],
  studentCount: 1,
  supervisors,
})

describe('supervisorPickerOptions (OOC-169)', () => {
  it('offers who can be assigned and, after them, who is on the page without the permission', () => {
    const options = supervisorPickerOptions(
      [
        { userId: 'ana', name: 'Ana', email: 'ana@example.com' },
        { userId: 'zoe', name: 'Zoe', email: 'zoe@example.com' },
      ],
      [
        run([
          { userId: 'zoe', name: 'Zoe', eligible: true },
          { userId: 'bea', name: 'Bea', eligible: false },
        ]),
        run([{ userId: 'bea', name: 'Bea', eligible: false }]),
      ],
    )
    expect(options).toEqual([
      { userId: 'ana', name: 'Ana', eligible: true },
      { userId: 'zoe', name: 'Zoe', eligible: true },
      { userId: 'bea', name: 'Bea', eligible: false },
    ])
  })
})
