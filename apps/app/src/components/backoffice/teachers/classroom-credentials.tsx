'use client'

import { useState, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { BoIcon } from '@/components/backoffice/icons'
import { formatDate, type Locale } from '@/lib/format'
import type { ClassroomCredentials } from '@/lib/backoffice/classroom-accounts-client'

/**
 * Who is looking at the login: the team handing it out, or the teacher who
 * uses it. Each one accepts a different responsibility before copying the
 * password (OOC-221).
 */
export type ClassroomCredentialsAudience = 'staff' | 'teacher'

/**
 * A Classroom login shown back (OOC-196): e-mail and password, each with a
 * copy button. Used by the accounts screen after a reveal and by the teacher's
 * "Ver mis accesos de Classroom". The password is in the DOM only while this
 * is open — it is fetched on the click, never with the page. Copying the
 * password asks for the acknowledgement first (OOC-221); the e-mail copies
 * freely.
 */
export function ClassroomCredentialsCard({
  credentials,
  audience,
}: {
  credentials: ClassroomCredentials
  audience: ClassroomCredentialsAudience
}) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const [acknowledged, setAcknowledged] = useState(false)

  return (
    <div className="flex flex-col gap-3">
      <CopyRow label={t('classroom_accounts.field_email')} value={credentials.email} />
      <CopyRow
        label={t('classroom_accounts.field_password')}
        value={credentials.password}
        mono
        copyDisabled={!acknowledged}
      />
      <AcknowledgementCheckbox checked={acknowledged} onChange={setAcknowledged}>
        {t(audience === 'staff' ? 'classroom_accounts.ack_copy_staff' : 'classroom_accounts.ack_copy_teacher')}
      </AcknowledgementCheckbox>
      <p className="text-xs text-muted-foreground">
        {t('classroom_accounts.password_changed', { date: formatDate(credentials.passwordChangedAt, locale) })}
      </p>
    </div>
  )
}

/** The "I understand" box a password action waits for (OOC-221). */
export function AcknowledgementCheckbox({
  checked,
  onChange,
  children,
}: {
  checked: boolean
  onChange: (checked: boolean) => void
  children: ReactNode
}) {
  return (
    <label className="flex min-h-tap cursor-pointer items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 accent-brand-blue"
      />
      <span>{children}</span>
    </label>
  )
}

function CopyRow({
  label,
  value,
  mono = false,
  copyDisabled = false,
}: {
  label: string
  value: string
  mono?: boolean
  copyDisabled?: boolean
}) {
  const t = useTranslations('bo')
  const [copied, setCopied] = useState(false)

  async function copy() {
    if (copyDisabled) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // No clipboard (an old browser, a page without permission): the value is on screen to select.
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2 rounded-lg border border-line bg-cream px-3 py-2">
        <span className={`min-w-0 flex-1 select-all break-all text-sm text-ink ${mono ? 'font-mono' : ''}`}>{value}</span>
        <button
          type="button"
          onClick={() => void copy()}
          disabled={copyDisabled}
          className="inline-flex min-h-tap shrink-0 items-center gap-1 rounded-md px-2 text-xs font-semibold text-brand-blue transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          <BoIcon name={copied ? 'check' : 'copy'} size={14} />
          {t(copied ? 'classroom_accounts.copied' : 'classroom_accounts.copy')}
        </button>
      </div>
    </div>
  )
}
