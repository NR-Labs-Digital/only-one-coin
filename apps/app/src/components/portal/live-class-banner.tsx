'use client'

import { useEffect, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { liveClasses, type LiveCandidate, type LiveClass } from '@/lib/portal/live-class'
import { HelpHint } from '@/components/backoffice/help-hint'
import { TeacherHero } from '@/components/docente/teacher-hero'
import { Icon } from './icons'
import { HERO_PRIMARY } from './hero-buttons'

/** How often the browser asks the schedule again — a class starts on the minute. */
const TICK_MS = 30_000

/**
 * The home's class slot. While a class is on the air (by its schedule, Lima
 * time — `lib/portal/live-class.ts`) it is the "EN VIVO" card with the Meet as
 * the one big button — the teacher portal's navy hero, ringed in yellow; otherwise it is whatever the server rendered (the next
 * class card), passed in as `children`.
 *
 * The server's answer comes in as `initial`, so the first paint matches; the
 * browser then re-checks every 30 s, so a student who left the tab open sees
 * the card light up when the class starts and go out when it ends.
 */
export function LiveClassBanner({
  candidates,
  initial,
  children,
}: {
  candidates: LiveCandidate[]
  initial: LiveClass[]
  children: ReactNode
}) {
  const t = useTranslations('portal')
  const tb = useTranslations('bo')
  const [live, setLive] = useState(initial)

  useEffect(() => {
    const tick = () => setLive(liveClasses(candidates, new Date()))
    tick()
    const id = window.setInterval(tick, TICK_MS)
    return () => window.clearInterval(id)
  }, [candidates])

  if (live.length === 0) return <>{children}</>

  return (
    <div className="flex flex-col gap-3">
      {live.map((c) => (
        <TeacherHero
          key={c.enrollmentId}
          className="ring-2 ring-brand-yellow"
          label={
            <span className="inline-flex items-center gap-2">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-yellow opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-yellow" />
              </span>
              {t('live_class.badge')} · {t('live_class.until', { time: c.endsAt })}
            </span>
          }
          title={c.courseName}
          subtitle={c.classGroupName}
          actions={
            <>
              <a href={c.url} target="_blank" rel="noopener noreferrer" className={HERO_PRIMARY}>
                <Icon name="video" size={16} />
                {c.isMeet ? t('live_class.join_meet') : t('live_class.join_classroom')}
              </a>
              <span className="text-white">
                <HelpHint what={tb('help.portal_live_class_what')} how={tb('help.portal_live_class_how')} />
              </span>
            </>
          }
        />
      ))}
    </div>
  )
}
