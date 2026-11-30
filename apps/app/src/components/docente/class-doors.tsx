'use client'

import { useTranslations } from 'next-intl'
import { Link } from '@/i18n/navigation'
import { BoIcon, type BoIconName } from '@/components/backoffice/icons'
import type { ClassDoorsResult } from '@/lib/docente/class-doors'

/**
 * The buttons of one class (see `classDoors`): the main one — Meet, or the
 * class group page when there is no Meet — then Classroom and the material.
 * A door with no link is not drawn. `tone` matches the surface: `dark` on
 * the navy header, `light` on a white card.
 */
export function ClassDoors({
  doors,
  tone,
  className = '',
}: {
  doors: ClassDoorsResult
  tone: 'dark' | 'light'
  className?: string
}) {
  const t = useTranslations('bo')
  const primary =
    'inline-flex min-h-tap items-center justify-center gap-1.5 rounded-lg bg-brand-blue px-4 text-sm font-semibold text-white transition hover:bg-brand-blue-deep sm:min-h-0 sm:py-2'
  const secondary =
    tone === 'dark'
      ? 'inline-flex min-h-tap items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 text-sm font-semibold text-white transition hover:bg-white/20 sm:min-h-0 sm:py-2'
      : 'inline-flex min-h-tap items-center gap-1.5 rounded-lg border border-line bg-white px-3 text-sm font-semibold text-ink transition hover:border-brand-blue hover:text-brand-blue sm:min-h-0 sm:py-2'

  return (
    <span className={`flex flex-wrap items-center gap-2 ${className}`}>
      {doors.primary === null ? null : doors.primary.kind === 'meet' ? (
        <a href={doors.primary.href} target="_blank" rel="noopener noreferrer" className={primary}>
          <BoIcon name="video" size={16} />
          {t('teacher_ui.enter_meet')}
        </a>
      ) : (
        <Link href={doors.primary.href} className={primary}>
          {t('teacher_ui.open_class')}
          <BoIcon name="chevron-right" size={15} />
        </Link>
      )}
      {doors.classroom && (
        <External href={doors.classroom} icon="courses" label={t('teacher_ui.classroom')} className={secondary} />
      )}
      {doors.material && (
        <External href={doors.material} icon="doc" label={t('teacher_ui.material')} className={secondary} />
      )}
    </span>
  )
}

function External({
  href,
  icon,
  label,
  className,
}: {
  href: string
  icon: BoIconName
  label: string
  className: string
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      <BoIcon name={icon} size={15} />
      {label}
    </a>
  )
}
