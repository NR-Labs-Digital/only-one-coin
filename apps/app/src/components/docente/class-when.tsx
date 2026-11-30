'use client'

import { useLocale, useTranslations } from 'next-intl'
import { formatDayShort, type Locale } from '@/lib/format'
import type { ClassWhen } from '@/lib/docente/schedule'

/** "Ahora", "En 90 min", "Hoy 19:00", "Mañana 19:00", "sáb 5 dic. · 09:00" — always Lima time. */
export function ClassWhenLabel({ when }: { when: ClassWhen }) {
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  switch (when.kind) {
    case 'now':
      return <>{t('teacher_ui.now')}</>
    case 'in_minutes':
      return when.minutes >= 60 ? (
        <>{t('teacher_ui.in_hours', { hours: Math.round(when.minutes / 60) })}</>
      ) : (
        <>{t('teacher_ui.in_minutes', { minutes: when.minutes })}</>
      )
    case 'today':
      return <>{t('teacher_ui.today_at', { time: when.time })}</>
    case 'tomorrow':
      return <>{t('teacher_ui.tomorrow_at', { time: when.time })}</>
    case 'day':
      return <>{t('teacher_ui.day_at', { day: formatDayShort(when.day, locale), time: when.time })}</>
  }
}
