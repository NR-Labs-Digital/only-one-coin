'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Dices, ListOrdered, Shuffle, Timer, Users } from 'lucide-react'
import { useRouter } from '@/i18n/navigation'
import { Card } from '@/components/backoffice/ui'
import { AutoGrid } from '@/components/layout/auto-grid'
import { TeacherHero } from '@/components/docente/teacher-hero'

/**
 * The class tools themselves (prototype, 30/11/2026): four small helpers for
 * the live class, on the names of the chosen class group's roster. All of it
 * is this screen's state — nothing is saved, nothing is sent, reloading the
 * page starts over. That is the point of a prototype here: the teacher tries
 * them in class before anyone decides which deserve a backend.
 */
export function ClassTools({
  classGroups,
  currentId,
  students,
  label,
  title,
}: {
  /** The header's label row — the screen's name, the prototype badge and its (?). */
  label: ReactNode
  /** The chosen class: course and module. */
  title: string
  /** The teacher's running class groups, already labelled. */
  classGroups: { id: string; label: string }[]
  currentId: string
  /** The roster's names, surname order — never a document or a contact. */
  students: string[]
}) {
  const t = useTranslations('bo')
  const router = useRouter()

  return (
    <div className="flex flex-col gap-4">
      {/* The class header of the portal, with the class picked in it. */}
      <TeacherHero
        as="h1"
        label={label}
        title={title}
        subtitle={t('class_tools.students_count', { count: students.length })}
        actions={
          classGroups.length > 1 ? (
            <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-slate-300">
              {t('class_tools.class_label')}
              <select
                value={currentId}
                onChange={(event) =>
                  router.replace(`/docente/tools?class=${encodeURIComponent(event.target.value)}`)
                }
                className="min-h-tap rounded-lg border border-white/20 bg-white/10 px-3 text-sm font-medium normal-case tracking-normal text-white outline-none transition focus:border-white/50 [&>option]:text-ink"
              >
                {classGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.label}
                  </option>
                ))}
              </select>
            </label>
          ) : undefined
        }
      />
      <p className="text-sm text-muted-foreground">{t('class_tools.subtitle')}</p>

      <AutoGrid min="20rem" gap="gap-4" className="items-start">
        <RandomStudent students={students} />
        <GroupMaker students={students} />
        <ClassTimer />
        <TurnOrder students={students} />
      </AutoGrid>
    </div>
  )
}

/** Fisher–Yates on a copy. Not a security matter — `Math.random` is enough. */
function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1))
    ;[copy[index], copy[other]] = [copy[other]!, copy[index]!]
  }
  return copy
}

function ToolCard({
  icon,
  title,
  children,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
}) {
  return (
    <Card as="section" className="flex flex-col gap-4 p-5">
      <h2 className="flex items-center gap-2 text-base font-semibold text-ink">
        <span className="grid size-8 place-items-center rounded-lg bg-sky-soft text-brand-blue">
          {icon}
        </span>
        {title}
      </h2>
      {children}
    </Card>
  )
}

const primaryButton =
  'inline-flex min-h-tap items-center justify-center gap-1.5 rounded-lg bg-brand-blue px-4 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:py-2'
const secondaryButton =
  'inline-flex min-h-tap items-center justify-center gap-1.5 rounded-lg border border-line bg-white px-3.5 text-sm font-semibold text-muted-foreground transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-40 sm:min-h-0 sm:py-2'
const numberField =
  'min-h-tap w-20 rounded-lg border border-line bg-white px-3 text-center text-sm tabular-nums text-ink outline-none transition focus:border-brand-blue focus:ring-2 focus:ring-brand-blue/15 sm:min-h-0 sm:py-1.5'

function NoStudents() {
  const t = useTranslations('bo')
  return <p className="text-sm text-muted-foreground">{t('class_tools.no_students')}</p>
}

/* ------------------------------------------------------- random student */

function RandomStudent({ students }: { students: string[] }) {
  const t = useTranslations('bo')
  const [noRepeat, setNoRepeat] = useState(true)
  /** Positions in the roster, not names — two students may share one. */
  const [drawn, setDrawn] = useState<number[]>([])
  const [shown, setShown] = useState<string | null>(null)
  const [rolling, setRolling] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearInterval(timer.current), [])

  const everyone = students.map((_, index) => index)
  const pool = noRepeat ? everyone.filter((index) => !drawn.includes(index)) : everyone

  function draw() {
    if (pool.length === 0) return
    const winner = pool[Math.floor(Math.random() * pool.length)]!
    // A short roll through the names, so the class sees the draw happen.
    let ticks = 0
    setRolling(true)
    window.clearInterval(timer.current)
    timer.current = window.setInterval(() => {
      ticks += 1
      if (ticks >= 10) {
        window.clearInterval(timer.current)
        setShown(students[winner]!)
        setDrawn((current) => [...current, winner])
        setRolling(false)
        return
      }
      setShown(students[Math.floor(Math.random() * students.length)]!)
    }, 70)
  }

  function reset() {
    window.clearInterval(timer.current)
    setRolling(false)
    setDrawn([])
    setShown(null)
  }

  return (
    <ToolCard icon={<Dices className="size-4" aria-hidden="true" />} title={t('class_tools.picker_title')}>
      {students.length === 0 ? (
        <NoStudents />
      ) : (
        <>
          <div
            aria-live="polite"
            className={`grid min-h-28 place-items-center rounded-xl px-4 text-center text-2xl font-bold ${
              shown && !rolling ? 'bg-brand-blue text-white' : 'bg-sky-soft text-ink'
            }`}
          >
            {shown ?? (
              <span className="text-sm font-normal text-muted-foreground">{t('class_tools.picker_empty')}</span>
            )}
          </div>
          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={noRepeat}
              onChange={(event) => setNoRepeat(event.target.checked)}
              className="size-4 accent-brand-blue"
            />
            {t('class_tools.picker_no_repeat')}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={draw} disabled={rolling || pool.length === 0} className={primaryButton}>
              <Dices className="size-4" aria-hidden="true" />
              {t('class_tools.picker_draw')}
            </button>
            <button type="button" onClick={reset} disabled={drawn.length === 0} className={secondaryButton}>
              {t('class_tools.reset')}
            </button>
            {noRepeat && (
              <span className="text-xs tabular-nums text-muted-foreground">
                {pool.length === 0
                  ? t('class_tools.picker_done')
                  : t('class_tools.picker_left', { count: pool.length })}
              </span>
            )}
          </div>
        </>
      )}
    </ToolCard>
  )
}

/* ------------------------------------------------------------ groups */

const GROUP_MODES = ['count', 'size'] as const

function GroupMaker({ students }: { students: string[] }) {
  const t = useTranslations('bo')
  const [mode, setMode] = useState<(typeof GROUP_MODES)[number]>('count')
  const [value, setValue] = useState(2)
  const [groups, setGroups] = useState<string[][] | null>(null)

  const max = Math.max(1, students.length)
  const amount = Math.min(Math.max(1, Math.floor(value) || 1), max)

  function make() {
    const order = shuffled(students)
    const count = mode === 'count' ? amount : Math.ceil(order.length / amount)
    // Dealt like cards: sizes never differ by more than one.
    const next: string[][] = Array.from({ length: count }, () => [])
    order.forEach((name, index) => next[index % count]!.push(name))
    setGroups(next)
  }

  return (
    <ToolCard icon={<Users className="size-4" aria-hidden="true" />} title={t('class_tools.groups_title')}>
      {students.length === 0 ? (
        <NoStudents />
      ) : (
        <>
          <div role="radiogroup" className="flex w-fit rounded-lg border border-line bg-white p-0.5">
            {GROUP_MODES.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={mode === option}
                onClick={() => setMode(option)}
                className={`min-h-tap rounded-md px-3 text-sm font-semibold transition sm:min-h-0 sm:py-1 ${
                  mode === option ? 'bg-brand-blue text-white' : 'text-muted-foreground hover:text-ink'
                }`}
              >
                {t(`class_tools.groups_mode_${option}`)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-ink">
              {t(mode === 'count' ? 'class_tools.groups_count_label' : 'class_tools.groups_size_label')}
              <input
                type="number"
                min={1}
                max={max}
                value={value}
                onChange={(event) => setValue(Number(event.target.value))}
                className={numberField}
              />
            </label>
            <button type="button" onClick={make} className={primaryButton}>
              <Shuffle className="size-4" aria-hidden="true" />
              {t(groups ? 'class_tools.groups_reshuffle' : 'class_tools.groups_make')}
            </button>
          </div>
          {groups && (
            <ol className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(7.5rem,1fr))]">
              {groups.map((members, index) => (
                <li key={index} className="rounded-lg border border-line bg-sky-soft/50 p-2.5">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-brand-blue">
                    {t('class_tools.groups_group', { number: index + 1 })}
                  </p>
                  <ul className="flex flex-col gap-0.5 text-sm text-ink">
                    {members.map((name, position) => (
                      <li key={position} className="truncate">
                        {name}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </ToolCard>
  )
}

/* ------------------------------------------------------------- timer */

const PRESETS = [1, 3, 5, 10] as const

function formatClock(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

/** A short beep through Web Audio — no file to ship; silent where the browser refuses. */
function beep() {
  try {
    const context = new AudioContext()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = 880
    gain.gain.value = 0.15
    oscillator.connect(gain).connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + 0.6)
    oscillator.onended = () => void context.close()
  } catch {
    // No audio here — the screen still says the time is up.
  }
}

function ClassTimer() {
  const t = useTranslations('bo')
  const [total, setTotal] = useState(5 * 60)
  const [left, setLeft] = useState(5 * 60)
  const [running, setRunning] = useState(false)
  /** When the countdown reaches zero, from `Date.now()` — the tab may sleep between ticks. */
  const endsAt = useRef<number | null>(null)

  useEffect(() => {
    if (!running) return
    const tick = window.setInterval(() => {
      const remaining = Math.max(0, Math.round(((endsAt.current ?? Date.now()) - Date.now()) / 1000))
      setLeft(remaining)
      if (remaining === 0) {
        setRunning(false)
        beep()
      }
    }, 250)
    return () => window.clearInterval(tick)
  }, [running])

  function choose(minutes: number) {
    const seconds = Math.min(Math.max(1, Math.round(minutes)), 180) * 60
    setRunning(false)
    setTotal(seconds)
    setLeft(seconds)
  }

  function toggle() {
    if (running) {
      setRunning(false)
      return
    }
    const from = left === 0 ? total : left
    setLeft(from)
    endsAt.current = Date.now() + from * 1000
    setRunning(true)
  }

  const done = left === 0

  return (
    <ToolCard icon={<Timer className="size-4" aria-hidden="true" />} title={t('class_tools.timer_title')}>
      <div
        aria-live="polite"
        className={`grid min-h-28 place-items-center rounded-xl text-5xl font-bold tabular-nums ${
          done ? 'bg-amber-100 text-amber-800' : 'bg-sky-soft text-ink'
        }`}
      >
        {done ? <span className="text-2xl">{t('class_tools.timer_done')}</span> : formatClock(left)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {PRESETS.map((minutes) => (
          <button
            key={minutes}
            type="button"
            onClick={() => choose(minutes)}
            className={`${secondaryButton} ${total === minutes * 60 ? 'border-brand-blue text-brand-blue' : ''}`}
          >
            {t('class_tools.timer_minutes', { count: minutes })}
          </button>
        ))}
        <label className="flex items-center gap-2 text-sm text-ink">
          {t('class_tools.timer_custom_label')}
          <input
            type="number"
            min={1}
            max={180}
            defaultValue={5}
            onChange={(event) => {
              const minutes = Number(event.target.value)
              if (minutes > 0) choose(minutes)
            }}
            className={numberField}
          />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={toggle} className={primaryButton}>
          {running
            ? t('class_tools.timer_pause')
            : left < total && !done
              ? t('class_tools.timer_resume')
              : t('class_tools.timer_start')}
        </button>
        <button
          type="button"
          onClick={() => choose(total / 60)}
          disabled={left === total && !running}
          className={secondaryButton}
        >
          {t('class_tools.reset')}
        </button>
      </div>
    </ToolCard>
  )
}

/* ------------------------------------------------------------- turns */

function TurnOrder({ students }: { students: string[] }) {
  const t = useTranslations('bo')
  /** Positions in the roster, not names — two students may share one. */
  const [order, setOrder] = useState<number[] | null>(null)
  const [done, setDone] = useState<number[]>([])

  function shuffle() {
    setOrder(shuffled(students.map((_, index) => index)))
    setDone([])
  }

  function toggle(student: number) {
    setDone((current) =>
      current.includes(student) ? current.filter((other) => other !== student) : [...current, student],
    )
  }

  return (
    <ToolCard icon={<ListOrdered className="size-4" aria-hidden="true" />} title={t('class_tools.turns_title')}>
      {students.length === 0 ? (
        <NoStudents />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={shuffle} className={primaryButton}>
              <Shuffle className="size-4" aria-hidden="true" />
              {t(order ? 'class_tools.turns_reshuffle' : 'class_tools.turns_shuffle')}
            </button>
            {order && (
              <span className="text-xs tabular-nums text-muted-foreground">
                {t('class_tools.turns_progress', { done: done.length, total: order.length })}
              </span>
            )}
          </div>
          {order ? (
            <>
              <p className="text-xs text-muted-foreground">{t('class_tools.turns_hint')}</p>
              <ol className="flex max-h-80 flex-col gap-1 overflow-y-auto">
                {order.map((student, index) => {
                  const spoke = done.includes(student)
                  return (
                    <li key={student}>
                      <button
                        type="button"
                        aria-pressed={spoke}
                        onClick={() => toggle(student)}
                        className={`flex min-h-tap w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition sm:min-h-0 sm:py-1.5 ${
                          spoke ? 'text-muted-foreground line-through' : 'text-ink hover:bg-sky-soft'
                        }`}
                      >
                        <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                          {index + 1}
                        </span>
                        <span className="truncate">{students[student]}</span>
                      </button>
                    </li>
                  )
                })}
              </ol>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{t('class_tools.turns_empty')}</p>
          )}
        </>
      )}
    </ToolCard>
  )
}
