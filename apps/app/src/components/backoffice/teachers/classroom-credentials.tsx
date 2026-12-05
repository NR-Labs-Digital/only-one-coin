'use client'

import { useState, type ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { BoIcon } from '@/components/backoffice/icons'
import { formatDate, type Locale } from '@/lib/format'
import type { ClassroomCredentials } from '@/lib/backoffice/classroom-accounts-client'

/**
 * Who is looking at the login: the team handing it out, or the teacher who
 * uses it. Each one accepts a different responsibility before the password
 * shows (OOC-221).
 */
export type ClassroomCredentialsAudience = 'staff' | 'teacher'

/**
 * A Classroom login shown back (OOC-196): the e-mail, and the password once
 * the person ticks the acknowledgement (OOC-221) — until then it stays dotted
 * and cannot be copied, so the box is read before the password leaves the
 * screen, not after. Used by the accounts screen after a reveal and by the
 * teacher's "Ver mis accesos de Classroom". The password is in the DOM only
 * while this is open: it is fetched on the click, never with the page.
 *
 * The caller's dialog gives the padding; this is the body.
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
    <div className="flex flex-col gap-4">
      <CredentialRow label={t('classroom_accounts.field_email')} value={credentials.email} />
      <CredentialRow
        label={t('classroom_accounts.field_password')}
        value={credentials.password}
        mono
        hidden={!acknowledged}
        hiddenHint={t('classroom_accounts.password_hidden_hint')}
      />
      <AcknowledgementCheckbox checked={acknowledged} onChange={setAcknowledged}>
        {t(audience === 'staff' ? 'classroom_accounts.ack_copy_staff' : 'classroom_accounts.ack_copy_teacher')}
      </AcknowledgementCheckbox>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <BoIcon name="clock" size={14} />
        {t('classroom_accounts.password_changed', { date: formatDate(credentials.passwordChangedAt, locale) })}
      </p>
    </div>
  )
}

/** The "I understand" line a password action waits for (OOC-221). */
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
    <label
      className={`flex min-h-tap cursor-pointer items-start gap-3 rounded-lg border px-3 py-2.5 text-sm leading-snug transition ${
        checked ? 'border-brand-blue/40 bg-brand-blue/5 text-ink' : 'border-line bg-white text-muted-foreground hover:border-brand-blue/30'
      }`}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-brand-blue"
      />
      <span>{children}</span>
    </label>
  )
}

function CredentialRow({
  label,
  value,
  mono = false,
  hidden = false,
  hiddenHint,
}: {
  label: string
  value: string
  mono?: boolean
  /** Dotted and not copyable until the acknowledgement is ticked. */
  hidden?: boolean
  hiddenHint?: string
}) {
  const t = useTranslations('bo')
  const [copied, setCopied] = useState(false)

  async function copy() {
    if (hidden) return
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // No clipboard (an old browser, a page without permission): the value is on screen to select.
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex min-h-tap items-center gap-2 rounded-lg border border-line bg-white py-1 pl-3 pr-1">
        {hidden ? (
          <span className="flex min-w-0 flex-1 items-center gap-2 text-sm text-muted-foreground">
            <span aria-hidden className="tracking-[0.2em]">
              ••••••••
            </span>
            <span className="truncate text-xs">{hiddenHint}</span>
          </span>
        ) : (
          <span className={`min-w-0 flex-1 select-all break-all text-sm text-ink ${mono ? 'font-mono' : ''}`}>
            {value}
          </span>
        )}
        {!hidden && (
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex min-h-tap shrink-0 items-center gap-1.5 rounded-md px-3 text-sm font-semibold text-brand-blue transition hover:bg-brand-blue/5"
          >
            <BoIcon name={copied ? 'check' : 'copy'} size={16} />
            {t(copied ? 'classroom_accounts.copied' : 'classroom_accounts.copy')}
          </button>
        )}
      </div>
    </div>
  )
}
