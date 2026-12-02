'use client'

import { useState, useTransition } from 'react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/i18n/navigation'
import { createReportTopic, retireReportTopic, updateReportTopic } from '@/lib/backoffice/supervision-reports-client'
import {
  keywordsText,
  parseKeywordsInput,
  type ReportErrorKey,
  type ReportTopicItem,
} from '@/lib/backoffice/supervision-reports-shared'
import { Card } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'

const inputClass =
  'min-h-tap rounded-lg border border-line bg-white px-3 py-1.5 text-sm text-ink outline-none focus:border-brand-blue sm:min-h-0'
const buttonClass =
  'inline-flex min-h-tap items-center rounded-lg px-3 py-1.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40'

/**
 * The report topics (OOC-174): the themes the summary of a teacher report
 * groups the supervisors' points into, each with its keywords and order.
 * Each row saves on its own; a change applies to reports generated from now
 * on — a frozen report keeps what it printed. Retiring is refused for the
 * last one.
 */
export function ReportTopicsEditor({ initial }: { initial: ReportTopicItem[] }) {
  const t = useTranslations('bo')
  const nextPosition = Math.max(0, ...initial.map((topic) => topic.position)) + 1
  return (
    <Card className="flex flex-col gap-4 p-4">
      <span className="flex items-center gap-1.5 text-sm font-semibold text-ink">
        {t('supervision.report_topics.title')}
        <HelpHint what={t('help.supervision_report_topics_what')} how={t('help.supervision_report_topics_how')} />
      </span>
      <ul className="flex flex-col gap-3">
        {initial.map((topic) => (
          <li key={topic.id}>
            <TopicRow topic={topic} />
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-2 border-t border-line pt-3">
        <span className="text-sm font-semibold text-ink">{t('supervision.report_topics.add_title')}</span>
        <TopicRow topic={{ id: '', name: '', keywords: [], position: nextPosition }} />
      </div>
    </Card>
  )
}

function TopicRow({ topic }: { topic: ReportTopicItem }) {
  const t = useTranslations('bo')
  const router = useRouter()
  const isNew = topic.id === ''
  const [name, setName] = useState(topic.name)
  const [keywords, setKeywords] = useState(keywordsText(topic.keywords))
  const [position, setPosition] = useState(topic.position)
  const [error, setError] = useState<ReportErrorKey | null>(null)
  const [pending, startTransition] = useTransition()
  const parsed = parseKeywordsInput(keywords)
  const dirty = name !== topic.name || keywordsText(parsed) !== keywordsText(topic.keywords) || position !== topic.position

  function run(action: () => Promise<{ ok: true } | { ok: false; error: ReportErrorKey }>) {
    setError(null)
    startTransition(async () => {
      const result = await action()
      if (!result.ok) {
        setError(result.error)
        return
      }
      if (isNew) {
        setName('')
        setKeywords('')
        setPosition(topic.position + 1)
      }
      router.refresh()
    })
  }

  const body = { name, keywords: parsed, position }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold text-muted-foreground sm:w-72">
          {t('supervision.report_topics.field_name')}
          <input value={name} maxLength={200} onChange={(event) => setName(event.target.value)} className={`${inputClass} w-full`} />
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-semibold text-muted-foreground">
          <span className="flex items-center gap-1.5">
            {t('supervision.report_topics.field_keywords')}
            <HelpHint what={t('help.supervision_report_keywords_what')} />
          </span>
          <input value={keywords} onChange={(event) => setKeywords(event.target.value)} className={`${inputClass} w-full`} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
          {t('supervision.report_topics.field_position')}
          <input
            type="number"
            min={0}
            max={1000}
            step={1}
            value={position}
            onChange={(event) => setPosition(Number(event.target.value))}
            className={`${inputClass} w-20`}
          />
        </label>
        <span className="flex gap-2">
          <button
            type="button"
            className={`${buttonClass} bg-brand-blue text-white hover:bg-brand-blue-deep`}
            disabled={pending || !dirty || name.trim() === '' || parsed.length === 0}
            onClick={() => run(() => (isNew ? createReportTopic(body) : updateReportTopic(topic.id, body)))}
          >
            {t(isNew ? 'supervision.report_topics.add' : 'supervision.report_topics.save')}
          </button>
          {!isNew && (
            <button
              type="button"
              className={`${buttonClass} border border-line bg-white text-ink hover:border-danger`}
              disabled={pending}
              onClick={() => run(() => retireReportTopic(topic.id))}
            >
              {t('supervision.report_topics.retire')}
            </button>
          )}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-sm font-semibold text-danger">
          {t(`supervision.reports.errors.${error}`)}
        </p>
      )}
    </div>
  )
}
