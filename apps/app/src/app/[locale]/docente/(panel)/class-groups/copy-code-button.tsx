'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { BoIcon } from '@/components/backoffice/icons'

/**
 * Copies the class group's code — what the teacher pastes into a message to
 * coordination. Sits next to the code in the class header; `tone` follows
 * the surface it is on.
 */
export function CopyButton({ value, tone = 'light' }: { value: string; tone?: 'light' | 'dark' }) {
  const t = useTranslations('bo')
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1500)
    } catch {
      // Clipboard refused (insecure context, permission) — the code is still
      // on screen to select by hand.
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? t('class_facts.copied') : t('class_facts.copy')}
      title={copied ? t('class_facts.copied') : t('class_facts.copy')}
      className={`relative z-10 grid size-6 place-items-center rounded-md transition ${
        copied
          ? tone === 'dark' ? 'text-emerald-300' : 'text-emerald-600'
          : tone === 'dark'
            ? 'text-slate-300 hover:bg-white/10 hover:text-white'
            : 'text-muted-foreground hover:bg-sky-soft hover:text-brand-blue'
      }`}
    >
      <BoIcon name={copied ? 'check' : 'copy'} size={13} />
    </button>
  )
}
