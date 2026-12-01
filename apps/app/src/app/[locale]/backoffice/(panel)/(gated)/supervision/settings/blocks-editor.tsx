'use client'

import { useCallback, useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { updateSupervisionBlocks } from '@/lib/backoffice/supervision-client'
import type { SupervisionErrorKey } from '@/lib/backoffice/supervision-form'
import { Card } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'
import { Toast } from '@/components/backoffice/controls'

const inputClass =
  'min-h-tap rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue sm:min-h-0'
const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg px-3.5 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40'

/** The agenda's time blocks (OOC-172): add, change or remove a time, then save the whole list. */
export function BlocksEditor({ initial }: { initial: string[] }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const [blocks, setBlocks] = useState(initial)
  const [error, setError] = useState<SupervisionErrorKey | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()
  const dismissToast = useCallback(() => setToast(null), [])

  function save() {
    setError(null)
    startTransition(async () => {
      const result = await updateSupervisionBlocks(blocks.filter((block) => block !== ''))
      if (!result.ok) {
        setError(result.error)
        return
      }
      setBlocks(result.blocks)
      setToast(t('supervision.settings.saved'))
      router.refresh()
    })
  }

  return (
    <Card className="flex flex-col gap-4 p-4">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        {t('supervision.settings.blocks_title')}
        <HelpHint what={t('help.supervision_blocks_setting_what')} how={t('help.supervision_blocks_setting_how')} />
      </span>
      <ul className="flex flex-col gap-2">
        {blocks.map((block, index) => (
          <li key={index} className="flex items-center gap-2">
            <input
              type="time"
              value={block}
              aria-label={t('supervision.settings.block_n', { n: index + 1 })}
              className={inputClass}
              onChange={(event) =>
                setBlocks((current) => current.map((value, i) => (i === index ? event.target.value : value)))
              }
            />
            <button
              type="button"
              className={`${buttonClass} border border-line bg-white text-ink hover:border-danger`}
              disabled={blocks.length <= 1}
              onClick={() => setBlocks((current) => current.filter((_, i) => i !== index))}
            >
              {t('supervision.settings.remove')}
            </button>
          </li>
        ))}
      </ul>
      <span className="flex flex-wrap gap-2">
        <button
          type="button"
          className={`${buttonClass} border border-line bg-white text-ink hover:border-brand-blue`}
          onClick={() => setBlocks((current) => [...current, ''])}
        >
          {t('supervision.settings.add')}
        </button>
        <button
          type="button"
          className={`${buttonClass} bg-brand-blue text-white hover:bg-brand-blue-deep`}
          disabled={pending}
          onClick={save}
        >
          {t('supervision.settings.save')}
        </button>
      </span>
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t(`supervision.errors.${error}`)}
        </p>
      )}
      <Toast message={toast} onDismiss={dismissToast} />
    </Card>
  )
}
