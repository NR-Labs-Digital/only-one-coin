'use server'

import { revalidatePath } from 'next/cache'
import { apiFetch } from '@/lib/backoffice/api-client'

export type SurveyError = 'not_open' | 'already_answered' | 'outdated' | 'incomplete' | 'generic'

export type SurveyActionState = { status: 'idle' } | { status: 'sent' } | { status: 'error'; error: SurveyError }

const REASONS: Record<string, SurveyError> = {
  'student_survey.not_open': 'not_open',
  'student_survey.already_answered': 'already_answered',
  'student_survey.outdated_version': 'outdated',
  'student_survey.answer_invalid': 'incomplete',
}

/**
 * Answers the survey of an enrollment's teacher (OOC-165). Whether the
 * account reaches the enrollment, whether the window is open and whether the
 * ratings hold is the API's call; this carries the answer back as a code the
 * screen translates.
 */
export async function submitSurvey(_previous: SurveyActionState, formData: FormData): Promise<SurveyActionState> {
  const enrollmentId = formData.get('enrollmentId')?.toString() ?? ''
  const formVersion = formData.get('formVersion')?.toString() ?? ''
  const scores: Record<string, number> = {}
  for (const [name, value] of formData.entries()) {
    if (name.startsWith('score.')) scores[name.slice('score.'.length)] = Number(value)
  }
  const comment = formData.get('comment')?.toString() ?? ''

  const response = await apiFetch('/api/v1/portal/surveys', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enrollmentId, formVersion, scores, comment: comment.trim() === '' ? null : comment }),
  }).catch(() => null)

  if (!response?.ok) {
    const body = (await response?.json().catch(() => null)) as { reason?: string } | null
    return { status: 'error', error: REASONS[body?.reason ?? ''] ?? 'generic' }
  }
  revalidatePath('/[locale]/portal', 'layout')
  return { status: 'sent' }
}
