'use client'

import { useTranslations } from 'next-intl'
import { PAYMENT_LEDGER_STATES, type PaymentLedgerState } from '@/lib/backoffice/payment-ledger-query'
import { ListStateTabs } from '@/components/backoffice/list-state-tabs'
import { HelpHint } from '@/components/backoffice/help-hint'

/**
 * The one row that cuts Payments: Abiertos (the review queue), Resueltos and
 * Todos (the ledger). Drawn by both halves of the screen, each with its own
 * navigation — the open tab and the other two read different URLs.
 */
export function PaymentStateTabs({
  active,
  onSelect,
}: {
  active: PaymentLedgerState
  onSelect: (state: PaymentLedgerState) => void
}) {
  const t = useTranslations('bo')
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <ListStateTabs
        label={t('payments.state_label')}
        active={active}
        onSelect={onSelect}
        tabs={PAYMENT_LEDGER_STATES.map((state) => ({
          key: state,
          label: t(`payments.state_${state}`),
        }))}
      />
      <HelpHint what={t('help.payment_state_tabs_what')} how={t('help.payment_state_tabs_how')} />
    </div>
  )
}
