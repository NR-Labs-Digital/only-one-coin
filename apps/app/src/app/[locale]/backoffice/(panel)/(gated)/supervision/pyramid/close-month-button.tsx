'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { closeRiskMonth } from '@/lib/backoffice/supervision-risk-client'
import type { RiskErrorKey } from '@/lib/backoffice/supervision-risk-shared'
import { BoIcon } from '@/components/backoffice/icons'
import { HelpHint } from '@/components/backoffice/help-hint'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'

/**
 * Closes a month of the pyramid (OOC-214): each teacher's final level is saved
 * with today's rules and nothing changes it afterwards. Asks once, saying how
 * many teachers are saved and that it cannot be undone.
 */
export function CloseMonthButton({ month, monthLabel, teachers }: { month: string; monthLabel: string; teachers: number }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<RiskErrorKey | null>(null)

  async function close() {
    setPending(true)
    setError(null)
    try {
      const result = await closeRiskMonth(month)
      if (!result.ok) {
        setError(result.error)
        return
      }
      setOpen(false)
      router.refresh()
    } finally {
      setPending(false)
    }
  }

  return (
    <span className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          setError(null)
          setOpen(true)
        }}
        className="inline-flex min-h-tap items-center rounded-lg bg-brand-blue px-3.5 py-1.5 text-sm font-semibold text-white transition hover:bg-brand-blue-deep"
      >
        {t('supervision.pyramid.close_button')}
      </button>
      <HelpHint what={t('help.supervision_pyramid_close_what')} how={t('help.supervision_pyramid_close_how')} />

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !pending) setOpen(false)
        }}
      >
        <DialogContent closeLabel={t('supervision.pyramid.close_dialog')} className="bg-white">
          <DialogHeader className="gap-2 border-b border-line p-5 pr-14">
            <DialogTitle className="text-base font-semibold text-ink">
              {t('supervision.pyramid.close_title', { month: monthLabel })}
            </DialogTitle>
            <DialogDescription>{t('supervision.pyramid.close_body', { count: teachers })}</DialogDescription>
          </DialogHeader>

          {error && (
            <div className="p-5 pb-0">
              <p
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
              >
                <BoIcon name="alert" size={16} className="mt-0.5 shrink-0" />
                {t(`supervision.pyramid.errors.${error}`)}
              </p>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 p-5 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={pending}
              className="min-h-tap rounded-lg border border-line px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t('supervision.pyramid.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void close()}
              disabled={pending}
              className="inline-flex min-h-tap items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {pending && <BoIcon name="spinner" size={16} className="animate-spin" />}
              {t(pending ? 'supervision.pyramid.closing' : 'supervision.pyramid.close_confirm')}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </span>
  )
}
