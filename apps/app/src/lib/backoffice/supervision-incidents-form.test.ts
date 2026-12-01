import { describe, expect, it } from 'vitest'
import {
  emptyIncidentDraft,
  incidentBodyOf,
  incidentDraftOf,
  incidentErrorOf,
  missingIncidentFields,
} from './supervision-incidents-form'
import type { IncidentDetail } from './supervision-incidents-shared'

describe('the incident form (OOC-173)', () => {
  it('starts today, with the teacher the agenda passed', () => {
    expect(emptyIncidentDraft('2026-12-01', 't1')).toEqual({
      incidentDate: '2026-12-01',
      teacherId: 't1',
      typeId: null,
      description: '',
    })
    expect(emptyIncidentDraft('2026-12-01').teacherId).toBeNull()
  })

  it('names what is missing, a blank description counting as empty', () => {
    expect(missingIncidentFields({ incidentDate: '2026-12-01', teacherId: null, typeId: null, description: '   ' })).toEqual([
      'teacherId',
      'typeId',
      'description',
    ])
    expect(missingIncidentFields({ incidentDate: '2026-12-01', teacherId: 't', typeId: 'x', description: 'Faltó.' })).toEqual([])
  })

  it('sends the description trimmed', () => {
    expect(incidentBodyOf({ incidentDate: '2026-11-30', teacherId: 't', typeId: 'x', description: '  Faltó.  ' })).toEqual({
      incidentDate: '2026-11-30',
      teacherId: 't',
      typeId: 'x',
      description: 'Faltó.',
    })
  })

  it('maps the API reasons to screen keys', () => {
    expect(incidentErrorOf('supervision.incident_not_found')).toBe('not_found')
    expect(incidentErrorOf('supervision.incident_type_not_found')).toBe('type_not_found')
    expect(incidentErrorOf('supervision.incident_type_name_taken')).toBe('name_taken')
    expect(incidentErrorOf('supervision.incident_type_last')).toBe('last_type')
    expect(incidentErrorOf('supervision.incident_teacher_not_eligible')).toBe('teacher_not_eligible')
    expect(incidentErrorOf('supervision.incident_field_invalid')).toBe('field_invalid')
    expect(incidentErrorOf('supervision.incident_date_in_future')).toBe('date_in_future')
    expect(incidentErrorOf('anything.else')).toBe('failed')
    expect(incidentErrorOf(undefined)).toBe('failed')
  })

  it('reads the four fields back from a detail', () => {
    const detail = {
      id: 'i1',
      incidentDate: '2026-11-30',
      teacherId: 't',
      teacherName: 'Ana',
      typeId: 'x',
      typeName: 'Otro',
      points: 2,
      grave: false,
      description: 'Faltó.',
      recordedByUserId: 'u',
      recordedByName: 'María',
      createdAt: '2026-11-30T20:00:00.000Z',
      canEdit: true,
    } satisfies IncidentDetail
    expect(incidentDraftOf(detail)).toEqual({ incidentDate: '2026-11-30', teacherId: 't', typeId: 'x', description: 'Faltó.' })
  })
})
