'use client'

import { useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import type { AgendaEvent } from '@/lib/agenda'
import { formatDayShort, type Locale } from '@/lib/format'
import { BoIcon } from '@/components/backoffice/icons'
import { ClassEventDialog } from '@/components/agenda/class-agenda'

/**
 * This week's classes, day by day, Monday first — a day without a class is
 * one quiet line, so the week keeps its shape. Each class opens the same
 * dialog as the calendar; times are Lima's.
 */
export function WeekStrip({
  week,
  today,
  nowMinutes,
  classLinks,
}: {
  week: { day: string; events: AgendaEvent[] }[]
  today: string
  nowMinutes: number
  /** `teacher.class_links`: the dialog's Meet, Classroom and material. */
  classLinks: boolean
}) {
  const [selected, setSelected] = useState<AgendaEvent | null>(null)
  const t = useTranslations('bo')
  const locale = useLocale() as Locale
  const empty = week.every((entry) => entry.events.length === 0)

  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <BoIcon name="clock" size={16} className="text-brand-blue" />
        {t('teacher_home.week_title')}
      </h2>
      {empty ? (
        <p className="text-sm text-muted-foreground">{t('teacher_home.no_class_week')}</p>
      ) : (
        <ol className="overflow-hidden rounded-2xl border border-line bg-white">
          {week.map(({ day, events }) => {
            const isToday = day === today
            const past = day < today
            return (
              <li
                key={day}
                className={`flex gap-4 border-b border-line px-4 py-2.5 last:border-b-0 ${isToday ? 'bg-sky-soft/60' : ''}`}
              >
                <span
                  className={`w-24 shrink-0 pt-1 text-xs font-semibold uppercase tracking-wide first-letter:uppercase ${
                    isToday ? 'text-brand-blue' : past ? 'text-slate-400' : 'text-muted-foreground'
                  }`}
                >
                  {formatDayShort(day, locale)}
                </span>
                {events.length === 0 ? (
                  <span className="pt-1 text-sm text-slate-400">—</span>
                ) : (
                  <ul className="flex min-w-0 flex-1 flex-col gap-1">
                    {events.map((event) => {
                      const over = past || (isToday && event.startMinutes + event.durationMinutes <= nowMinutes)
                      return (
                        <li key={`${event.group.id}:${event.startTime}`}>
                          <button
                            type="button"
                            onClick={() => setSelected(event)}
                            className={`flex min-h-tap w-full flex-wrap items-center gap-x-3 rounded-lg px-2 text-left transition hover:bg-sky-soft sm:min-h-0 sm:py-1 ${
                              over ? 'text-slate-400' : 'text-ink'
                            }`}
                          >
                            <span className="w-24 shrink-0 text-sm font-semibold tabular-nums">
                              {`${event.startTime}–${event.endTime}`}
                            </span>
                            <span className="min-w-0 truncate text-sm font-medium">{event.group.courseName}</span>
                            <span className="text-xs tabular-nums text-muted-foreground">
                              {event.group.module === null
                                ? event.group.code
                                : t('class_group_runs.code_with_module', {
                                    code: event.group.code,
                                    number: event.group.module,
                                  })}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </li>
            )
          })}
        </ol>
      )}
      <ClassEventDialog
        event={selected}
        today={today}
        nowMinutes={nowMinutes}
        classLinks={classLinks}
        classGroupBasePath="/docente/class-groups"
        showTeacher={false}
        onClose={() => setSelected(null)}
      />
    </section>
  )
}
