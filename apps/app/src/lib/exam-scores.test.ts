import { describe, expect, it } from 'vitest'
import type { AssessmentScheme } from '@ooc/domain/assessment'
import {
  courseAssessment,
  examCellInvalid,
  examDraftEmpty,
  examDraftOf,
  frozenAssessment,
  NOT_SAT,
  parseExamDraft,
  previewExamGrade,
} from './exam-scores'

/** OOC-181: the sheet's draft by exam, before the API computes the grade again. */

const SCHEME: AssessmentScheme = {
  id: 'scheme-1',
  key: 'mini',
  name: 'Mini',
  exams: [
    { key: 'quiz', label: 'Quiz', section: 'regular', maxInput: 20, bands: [{ from: 0, to: 13, points: 0 }, { from: 14, to: 20, points: 1 }] },
    { key: 'video', label: 'Video', section: 'regular', maxInput: 2, bands: null },
    { key: 'fwe', label: 'FWE', section: 'final', maxInput: 10, bands: null },
  ],
}

describe('a cell', () => {
  it.each([
    ['', false],
    ['14', false],
    [NOT_SAT, false],
    ['21', true],
    ['13.5', true],
    ['-1', true],
    ['abc', true],
  ])('%j invalid → %s', (raw, invalid) => {
    expect(examCellInvalid(SCHEME, 'quiz', raw)).toBe(invalid)
  })
})

describe('parseExamDraft', () => {
  it('is null while an exam is blank or wrong', () => {
    expect(parseExamDraft(SCHEME, { quiz: '14', video: '2' })).toBeNull()
    expect(parseExamDraft(SCHEME, { quiz: '14', video: '3', fwe: '5' })).toBeNull()
  })

  it('sends every exam, a score or not sat', () => {
    expect(parseExamDraft(SCHEME, { quiz: '14', video: NOT_SAT, fwe: ' 7 ' })).toEqual({ quiz: 14, video: NOT_SAT, fwe: 7 })
  })

  it('reads an empty draft as a row to skip', () => {
    expect(examDraftEmpty({})).toBe(true)
    expect(examDraftEmpty({ quiz: ' ' })).toBe(true)
    expect(examDraftEmpty({ quiz: '1' })).toBe(false)
  })

  it('starts a change from the scores as recorded', () => {
    expect(examDraftOf({ quiz: 14, video: NOT_SAT })).toEqual({ quiz: '14', video: NOT_SAT })
    expect(examDraftOf(null)).toEqual({})
  })
})

describe('previewExamGrade', () => {
  it('computes P and the grade as the API will', () => {
    expect(previewExamGrade({ scheme: SCHEME, intensive: false }, { quiz: '14', video: '2', fwe: '7' })).toMatchObject({
      value: { kind: 'score', score: 10 },
      participation: 3,
    })
  })

  it('says DA on a regular group missing the final, a sum on an intensive one', () => {
    const draft = { quiz: '14', video: '2', fwe: NOT_SAT }
    expect(previewExamGrade({ scheme: SCHEME, intensive: false }, draft)?.value).toEqual({ kind: 'did_not_sit' })
    expect(previewExamGrade({ scheme: SCHEME, intensive: true }, draft)?.value).toEqual({ kind: 'score', score: 3 })
  })

  it('is null while incomplete', () => {
    expect(previewExamGrade({ scheme: SCHEME, intensive: false }, { quiz: '14' })).toBeNull()
  })
})

describe('which scheme a sheet follows', () => {
  it('posts by the course today, changes by the scheme frozen on the grade', () => {
    const sheet = { assessment: { schemeId: 'scheme-1', intensive: true }, schemes: [SCHEME] }
    expect(courseAssessment(sheet)).toEqual({ scheme: SCHEME, intensive: true })
    expect(courseAssessment({ assessment: null, schemes: [SCHEME] })).toBeNull()
    expect(frozenAssessment({ schemeId: 'scheme-1', intensive: false, scores: {} }, [SCHEME])).toEqual({
      scheme: SCHEME,
      intensive: false,
    })
    expect(frozenAssessment(null, [SCHEME])).toBeNull()
  })
})
