import { describe, expect, it } from 'vitest'
import {
  bodyOf,
  draftOf,
  emptyDraft,
  limaDayOf,
  missingFields,
  parseDayParam,
  prefilledDraft,
  shiftDay,
  supervisionErrorOf,
  toggleDeviceIssue,
  type SupervisionDraft,
} from './supervision-form'
import type { SupervisionDetail } from './supervision-shared'

const KEYS = ['A1', 'A2', 'A3', 'B1', 'B2', 'B3', 'C1', 'D1', 'D2', 'D3', 'D4', 'E1', 'E2', 'E3', 'E4']

function filled(overrides: Partial<SupervisionDraft> = {}): SupervisionDraft {
  return {
    ...emptyDraft('2026-12-01'),
    classGroupModuleId: 'run-1',
    sessionNumber: '3',
    studentsConnected: '18',
    classroomCount: '2',
    deviceIssues: ['none'],
    arrival: 'on_time',
    requiresFollowUp: false,
    scores: Object.fromEntries(KEYS.map((key) => [key, 4])),
    ...overrides,
  }
}

describe('missingFields', () => {
  it('names everything a new form still lacks', () => {
    expect(missingFields(emptyDraft('2026-12-01'), KEYS)).toEqual([
      'classGroupModuleId',
      'sessionNumber',
      'scores',
      'studentsConnected',
      'classroomCount',
      'deviceIssues',
      'arrival',
      'requiresFollowUp',
    ])
  })

  it('takes a complete form', () => {
    expect(missingFields(filled(), KEYS)).toEqual([])
  })

  it('wants every one of the fifteen ratings', () => {
    const { E4: _dropped, ...scores } = filled().scores
    expect(missingFields(filled({ scores }), KEYS)).toEqual(['scores'])
  })

  it('takes zero students connected but not zero sessions or classrooms', () => {
    expect(missingFields(filled({ studentsConnected: '0' }), KEYS)).toEqual([])
    expect(missingFields(filled({ sessionNumber: '0', classroomCount: '0' }), KEYS)).toEqual([
      'sessionNumber',
      'classroomCount',
    ])
  })

  it('treats a count past the database column as missing, not as a number to send', () => {
    expect(missingFields(filled({ studentsConnected: '99999999999' }), KEYS)).toEqual(['studentsConnected'])
  })

  it('does not ask for the module run when correcting', () => {
    expect(missingFields(filled({ classGroupModuleId: null }), KEYS, { needsRun: false })).toEqual([])
  })
})

describe('toggleDeviceIssue', () => {
  it('lets Ninguno clear the problems, and a problem clear Ninguno', () => {
    expect(toggleDeviceIssue(['audio', 'camera'], 'none')).toEqual(['none'])
    expect(toggleDeviceIssue(['none'], 'audio')).toEqual(['audio'])
  })

  it('keeps several problems and unchecks one', () => {
    expect(toggleDeviceIssue(['audio'], 'camera')).toEqual(['audio', 'camera'])
    expect(toggleDeviceIssue(['audio', 'camera'], 'audio')).toEqual(['camera'])
  })
})

describe('bodyOf', () => {
  it('sends numbers as numbers and blank feedback as null', () => {
    expect(bodyOf(filled({ positiveNotes: '  ', improvementNotes: 'Más pausas.' }))).toEqual({
      sessionDate: '2026-12-01',
      sessionNumber: 3,
      studentsConnected: 18,
      classroomCount: 2,
      deviceIssues: ['none'],
      arrival: 'on_time',
      requiresFollowUp: false,
      positiveNotes: null,
      improvementNotes: 'Más pausas.',
      scores: filled().scores,
    })
  })
})

describe('draftOf', () => {
  it('reads a recorded supervision back into the form', () => {
    const detail = {
      classGroupModuleId: 'run-1',
      sessionDate: '2026-11-30',
      sessionNumber: 3,
      studentsConnected: 0,
      classroomCount: 2,
      deviceIssues: ['audio'],
      arrival: 'late_minor',
      requiresFollowUp: true,
      positiveNotes: null,
      improvementNotes: 'x',
      scores: { A1: 5 },
    } as unknown as SupervisionDetail
    expect(draftOf(detail)).toMatchObject({
      classGroupModuleId: 'run-1',
      sessionNumber: '3',
      studentsConnected: '0',
      positiveNotes: '',
      requiresFollowUp: true,
      scores: { A1: 5 },
    })
  })
})

describe('supervisionErrorOf', () => {
  it('maps the API reasons to screen keys', () => {
    expect(supervisionErrorOf('supervision.already_recorded')).toBe('already_recorded')
    expect(supervisionErrorOf('supervision.session_date_in_future')).toBe('date_in_future')
    expect(supervisionErrorOf('supervision.module_run_not_supervisable')).toBe('not_supervisable')
    expect(supervisionErrorOf('supervision.scores_mismatch')).toBe('scores_mismatch')
    expect(supervisionErrorOf('supervision.field_invalid')).toBe('field_invalid')
    expect(supervisionErrorOf('supervision.not_found')).toBe('not_found')
    expect(supervisionErrorOf('supervision.supervisor_not_eligible')).toBe('supervisor_not_eligible')
    expect(supervisionErrorOf('supervision.module_run_not_assignable')).toBe('not_assignable')
    expect(supervisionErrorOf('supervision.blocks_invalid')).toBe('blocks_invalid')
    expect(supervisionErrorOf(undefined)).toBe('failed')
  })
})

describe('limaDayOf', () => {
  it('is the calendar day in Lima, not in UTC', () => {
    // 03:00 UTC on the 2nd is still 22:00 of the 1st in Lima.
    expect(limaDayOf(new Date('2026-12-02T03:00:00Z'))).toBe('2026-12-01')
    expect(limaDayOf(new Date('2026-12-02T05:00:00Z'))).toBe('2026-12-02')
  })
})

describe('the agenda day (OOC-172)', () => {
  it('keeps a real day and falls back to today otherwise', () => {
    expect(parseDayParam('2026-11-28', '2026-12-01')).toBe('2026-11-28')
    expect(parseDayParam('2026-02-30', '2026-12-01')).toBe('2026-12-01')
    expect(parseDayParam('ontem', '2026-12-01')).toBe('2026-12-01')
    expect(parseDayParam(undefined, '2026-12-01')).toBe('2026-12-01')
  })

  it('moves a day across months and years', () => {
    expect(shiftDay('2026-12-01', -1)).toBe('2026-11-30')
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
  })

  it('prefills the class and the day from the agenda, never a future day', () => {
    const draft = prefilledDraft('2026-12-01', 'r1', '2026-11-30')
    expect(draft.classGroupModuleId).toBe('r1')
    expect(draft.sessionDate).toBe('2026-11-30')
    expect(prefilledDraft('2026-12-01', 'r1', '2026-12-05').sessionDate).toBe('2026-12-01')
    expect(prefilledDraft('2026-12-01', undefined, 'garbage')).toEqual(emptyDraft('2026-12-01'))
  })
})
