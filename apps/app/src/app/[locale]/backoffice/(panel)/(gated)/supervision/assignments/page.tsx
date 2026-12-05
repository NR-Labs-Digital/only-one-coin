import { getTranslations, setRequestLocale } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { getStaffSession } from '@/lib/backoffice/session'
import { canAssignSupervision } from '@/lib/backoffice/permissions'
import { listSupervisionAssignments, listSupervisionTeachers, listSupervisors } from '@/lib/backoffice/supervision'
import { listCatalogPeriods } from '@/lib/backoffice/catalog'
import { Card, EmptyState, PageHeader } from '@/components/backoffice/ui'
import { HelpHint } from '@/components/backoffice/help-hint'
import { SupervisionTabs } from '../supervision-tabs'
import { AssignmentBoard } from './assignment-board'

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value
}

/**
 * Which supervisor supervises which module run (OOC-169) — *Todas las
 * aulas*, kept apart from each supervisor's own agenda. For who holds
 * `supervision.assign`; the filters ride the query string so a filtered board
 * is a link.
 */
export default async function SupervisionAssignmentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { locale } = await params
  setRequestLocale(locale)
  const t = await getTranslations('bo')
  const staff = await getStaffSession()
  if (!canAssignSupervision(staff)) notFound()

  const query = await searchParams
  const page = Math.max(1, Number.parseInt(one(query.page) ?? '1', 10) || 1)
  const periodId = one(query.period) || undefined
  const teacherId = one(query.teacher) || undefined
  const block = one(query.block) || undefined
  const supervisorUserId = one(query.supervisor) || undefined
  const unassigned = one(query.unassigned) === '1'

  const [board, supervisors, periods, teachers] = await Promise.all([
    listSupervisionAssignments({ page, periodId, teacherId, block, supervisorUserId, unassigned }),
    listSupervisors(),
    // The period filter needs the catalog; a cargo without it gets the board without the filter.
    listCatalogPeriods(),
    // The teacher list is `supervision.record_own`; a cargo without it gets the board without the filter.
    listSupervisionTeachers(),
  ])

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t('supervision.title')}
        actions={<HelpHint what={t('help.supervision_assign_what')} how={t('help.supervision_assign_how')} />}
      />
      <SupervisionTabs />
      {board === null || supervisors === null ? (
        <Card className="p-4">
          <EmptyState icon="alert" title={t('supervision.assign.load_error')} body={t('class_groups.load_error_body')} />
        </Card>
      ) : (
        <AssignmentBoard
          // A new filter or page remounts the board: a selection never carries over runs no longer on screen.
          key={`${periodId ?? ''}|${teacherId ?? ''}|${block ?? ''}|${supervisorUserId ?? ''}|${unassigned}|${page}`}
          board={board}
          supervisors={supervisors}
          periods={(periods ?? []).map((period) => ({ id: period.id, name: period.name }))}
          teachers={teachers ?? []}
          filters={{
            periodId: periodId ?? '',
            teacherId: teacherId ?? '',
            block: block ?? '',
            supervisorUserId: supervisorUserId ?? '',
            unassigned,
          }}
          currentUserId={staff.id}
        />
      )}
    </div>
  )
}
