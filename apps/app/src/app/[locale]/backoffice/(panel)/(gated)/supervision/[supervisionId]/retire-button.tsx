'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { retireSupervision } from '@/lib/backoffice/supervision-client'
import type { SupervisionErrorKey } from '@/lib/backoffice/supervision-form'
import { HelpHint } from '@/components/backoffice/help-hint'

const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg border px-3 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40'

/**
 * Retires a supervision (OOC-172): asks once, then sends it to the history.
 * It frees the class and day to be recorded again; there is no undo on screen.
 */
export function RetireSupervisionButton({ supervisionId }: { supervisionId: string }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<SupervisionErrorKey | null>(null)
  const [pending, startTransition] = useTransition()

  function retire() {
    setError(null)
    startTransition(async () => {
      const result = await retireSupervision(supervisionId)
      if (!result.ok) {
        setError(result.error)
        return
      }
      router.push('/backoffice/supervision/history')
      router.refresh()
    })
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <span className="flex items-center gap-1.5">
        {confirming ? (
          <>
            <span className="text-sm text-ink">{t('supervision.retire.confirm')}</span>
            <button
              type="button"
              className={`${buttonClass} border-danger bg-danger text-white`}
              disabled={pending}
              onClick={retire}
            >
              {t('supervision.retire.yes')}
            </button>
            <button
              type="button"
              className={`${buttonClass} border-line bg-white text-ink`}
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              {t('supervision.retire.no')}
            </button>
          </>
        ) : (
          <button
            type="button"
            className={`${buttonClass} border-line bg-white text-danger hover:border-danger`}
            onClick={() => setConfirming(true)}
          >
            {t('supervision.retire.button')}
          </button>
        )}
        <HelpHint what={t('help.supervision_retire_what')} how={t('help.supervision_retire_how')} />
      </span>
      {error && (
        <span role="alert" className="text-sm font-semibold text-danger">
          {t(`supervision.errors.${error}`)}
        </span>
      )}
    </span>
  )
}
