import type { ReactNode } from 'react'

/**
 * The docente portal's header block: the brand navy with a small yellow label
 * on top, a large title, a muted line under it and the actions on the right.
 * Every screen of the portal opens on one — the home with the next class, a
 * class group with its doors, the calendar's dialog, the tools — so the
 * portal reads as one place (redesign of 30/11/2026).
 *
 * Plain markup, no hooks: server and client screens both use it. The actions
 * drop under the text when the column is narrow (`@container`), never because
 * of the window (`apps/app/CLAUDE.md`, layout).
 */
export function TeacherHero({
  label,
  title,
  subtitle,
  actions,
  children,
  className = '',
  as: Heading = 'h2',
}: {
  /** `h1` when the hero is the screen's title (a class group); `h2` under a page heading. */
  as?: 'h1' | 'h2'
  label?: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <section className={`@container rounded-2xl bg-sidebar px-5 py-4 text-white ${className}`}>
      <div className="flex flex-col gap-3 @2xl:flex-row @2xl:items-center @2xl:justify-between">
        <div className="min-w-0">
          {label && (
            <p className="text-[11px] font-bold uppercase tracking-wide text-brand-yellow">{label}</p>
          )}
          <Heading className="mt-0.5 text-xl font-bold leading-tight sm:text-2xl">{title}</Heading>
          {subtitle && <p className="mt-1 text-sm text-slate-300">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 @2xl:justify-end">{actions}</div>}
      </div>
      {children}
    </section>
  )
}
