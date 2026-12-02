'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { adjustRiskLevel } from '@/lib/backoffice/supervision-risk-client'
import {
  MAX_RISK_REASON_LENGTH,
  RISK_LEVELS,
  type RiskErrorKey,
  type RiskLevel,
  type RiskRowView,
} from '@/lib/backoffice/supervision-risk-shared'
import { BoIcon } from '@/components/backoffice/icons'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

const fieldClass =
  'w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink outline-none transition focus:border-brand-blue'
/** The select's value for "take the adjustment back". Never shown: the option's label comes from the locale. */
const REMOVE = 'remove'

/**
 * Adjusts a teacher's level for an open month (OOC-214): one of the five
 * levels, or back to the automatic one when an adjustment stands, always with
 * a reason. The newest adjustment wins; the history keeps every one.
 */
export function AdjustDialog({
  open,
  month,
  row,
  onClose,
  onSaved,
}: {
  open: boolean
  month: string
  row: RiskRowView
  onClose: () => void
  onSaved: () => void
}) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [choice, setChoice] = useState<string>('')
  const [reason, setReason] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<RiskErrorKey | null>(null)

  /* Every opening starts clean. */
  useEffect(() => {
    if (!open) return
    setChoice('')
    setReason('')
    setError(null)
  }, [open])

  const ready = choice !== '' && reason.trim() !== ''

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!ready || pending) return
    setPending(true)
    setError(null)
    try {
      const result = await adjustRiskLevel(month, row.teacherId, {
        level: choice === REMOVE ? null : (choice as RiskLevel),
        reason: reason.trim(),
      })
      if (!result.ok) {
        setError(result.error)
        return
      }
      onSaved()
      router.refresh()
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !pending) onClose()
      }}
    >
      <DialogContent closeLabel={t('supervision.pyramid.close_dialog')} className="bg-white">
        <form onSubmit={(event) => void submit(event)}>
          <DialogHeader className="gap-2 border-b border-line p-5 pr-14">
            <DialogTitle className="text-base font-semibold text-ink">
              {t('supervision.pyramid.adjust_title', { teacher: row.teacherName })}
            </DialogTitle>
            <DialogDescription>
              {t('supervision.pyramid.adjust_body', { level: t(`supervision.pyramid.level.${row.autoLevel}`) })}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-4 p-5">
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              {t('supervision.pyramid.adjust_level')}
              <select value={choice} onChange={(event) => setChoice(event.target.value)} className={fieldClass} required>
                <option value="" disabled>
                  {t('supervision.pyramid.adjust_pick')}
                </option>
                {RISK_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {t(`supervision.pyramid.level.${level}`)}
                  </option>
                ))}
                {row.adjustedLevel !== null && <option value={REMOVE}>{t('supervision.pyramid.adjust_remove')}</option>}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
              {t('supervision.pyramid.adjust_reason')}
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={MAX_RISK_REASON_LENGTH}
                rows={4}
                required
                className={fieldClass}
              />
            </label>

            {error && (
              <p
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
              >
                <BoIcon name="alert" size={16} className="mt-0.5 shrink-0" />
                {t(`supervision.pyramid.errors.${error}`)}
              </p>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-line p-5 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="min-h-tap rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t('supervision.pyramid.cancel')}
            </button>
            <button
              type="submit"
              disabled={!ready || pending}
              className="inline-flex min-h-tap items-center justify-center gap-1.5 rounded-lg bg-brand-blue px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending && <BoIcon name="spinner" size={16} className="animate-spin" />}
              {t(pending ? 'supervision.pyramid.saving' : 'supervision.pyramid.adjust_submit')}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
