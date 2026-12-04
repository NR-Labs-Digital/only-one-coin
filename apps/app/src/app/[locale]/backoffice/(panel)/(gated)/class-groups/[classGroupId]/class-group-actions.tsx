'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import type {
  AcademicPeriodItem,
  CatalogErrorKey,
  ClassGroupItem,
  ClassGroupStatus,
  CourseRow,
  TeacherOption,
} from '@/lib/backoffice/types'
import { catalogWrite, deleteClassGroups, setCatalogEntryOnOffer } from '@/lib/backoffice/catalog-client'
import { useRouter as useLocaleRouter } from '@/i18n/navigation'
import { NEXT_CLASS_GROUP_STATUS } from '@/lib/backoffice/class-group-status'
import { Card } from '@/components/backoffice/ui'
import { BoIcon } from '@/components/backoffice/icons'
import { Toast } from '@/components/backoffice/controls'
import { HelpHint } from '@/components/backoffice/help-hint'
import { RetireConfirmation } from '@/components/backoffice/retire-confirmation'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { canOpenSibling } from '@/lib/backoffice/class-group-prefill'
import { ClassGroupForm, type ClassGroupFormOutcome } from '../class-group-form'
import { OpenSiblingSheet } from '../open-sibling-sheet'

const primaryButtonClass =
  'inline-flex min-h-tap items-center gap-1.5 rounded-lg bg-brand-blue px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-brand-blue-deep disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-brand-blue'

const dangerButtonClass =
  'inline-flex min-h-tap items-center gap-1.5 rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-semibold text-red-700 transition hover:border-red-200 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40'

const secondaryButtonClass =
  'inline-flex min-h-tap items-center gap-1.5 rounded-lg border border-line bg-white px-3.5 py-2 text-sm font-semibold text-muted-foreground transition hover:text-ink disabled:cursor-not-allowed disabled:opacity-40'

/**
 * What the edit form reads from the class group. The form captures its
 * baseline once, on mount — so it is re-mounted whenever this changes (the
 * refresh after a save), and never diffs against values the server no longer
 * holds.
 */
function editBaseline(group: ClassGroupItem): string {
  return JSON.stringify([
    group.courseId,
    group.code,
    group.teacherId,
    group.module,
    group.fullCourse,
    group.classroomLinksByModule,
    group.meetUrl,
    group.slots,
    group.capacity,
    group.seatsTaken,
    group.status,
    group.startsOn,
    group.endsOn,
    group.enrollmentOpensAt,
    group.enrollmentClosesAt,
    group.modules.length,
  ])
}

/** Which inline confirmation is open, if any. */
type Confirming = 'advance' | 'retire' | 'restore' | 'delete' | null

/**
 * What coordination does to a class group from its page: move it one step
 * forward, edit it, and take it off the catalog or put it back.
 *
 * Status only moves forward, one step, after an inline confirmation that says
 * what the step means — there is no way back, a class group opened by mistake
 * is retired from the catalog instead (CLAUDE.md §1, "Catálogo sai do ar, não
 * some"). Retiring is never blocked by live enrollments: the confirmation
 * says how many are still standing before the click (OOC-70), and the toast
 * repeats it after. A retired class group only offers to come back.
 * Every write goes through `apps/api`, which is what actually decides
 * (CLAUDE.md §8); this re-reads the page afterwards.
 */
export function ClassGroupActions({
  group,
  courses,
  periods,
  teachers,
  canManage,
  canRetire,
}: {
  group: ClassGroupItem
  courses: CourseRow[]
  /** The periods the "another class group at this hour" wizard offers (OOC-217). */
  periods: AcademicPeriodItem[]
  /** The roster for the edit form's teacher picker; null when unreadable. */
  teachers: TeacherOption[] | null
  canManage: boolean
  /** Retiring and restoring are not every class-group writer's (OOC-95). */
  canRetire: boolean
}) {
  const t = useTranslations('bo')
  const router = useRouter()
  const localeRouter = useLocaleRouter()
  const [confirming, setConfirming] = useState<Confirming>(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<CatalogErrorKey | null>(null)
  /** The edit sheet: closed, the whole form, or the form with the cursor on the seats (OOC-217). */
  const [editing, setEditing] = useState<false | 'all' | 'capacity'>(false)
  /** The wizard for another class group at this one's hour (OOC-217). */
  const [openingSibling, setOpeningSibling] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [deleteFailed, setDeleteFailed] = useState(false)

  if (!canManage) return null

  const next = NEXT_CLASS_GROUP_STATUS[group.status]
  // Publishing needs the start date (API: `catalog.class_group_incomplete`;
  // the end is optional, OOC-218); the
  // button says why it is off instead of failing on click.
  const missingDates = group.status === 'draft' && !group.startsOn

  async function advance(to: ClassGroupStatus) {
    setPending(true)
    setError(null)
    const result = await catalogWrite<{ id: string; status: ClassGroupStatus }>(
      `/class-groups/${encodeURIComponent(group.id)}/status`,
      'POST',
      { to },
    )
    setPending(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setConfirming(null)
    setToast(t('class_group_actions.status_changed'))
    router.refresh()
  }

  async function setOnCatalog(verb: 'retire' | 'restore') {
    setPending(true)
    setError(null)
    const result = await setCatalogEntryOnOffer('class_group', group.id, verb)
    setPending(false)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setConfirming(null)
    setToast(
      verb === 'retire'
        ? t('class_group_actions.retired_notice', { count: result.data.liveEnrollments })
        : t('class_group_actions.restored'),
    )
    router.refresh()
  }

  /* Deleting takes the class group out for good (CLAUDE.md §1, exception of
     23/11/2026): erased from the platform when nobody ever touched it, out of
     every catalog screen when it has history. */
  const deletable = canRetire

  async function remove() {
    setPending(true)
    setError(null)
    const answer = await deleteClassGroups([group.id])
    setPending(false)
    const outcome = answer.results[0]?.outcome
    if (outcome === 'deleted' || outcome === 'erased' || outcome === 'not_found') {
      localeRouter.push('/backoffice/class-groups')
      router.refresh()
      return
    }
    setConfirming(null)
    setDeleteFailed(true)
  }

  const deleteButton = deletable && (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        setError(null)
        setDeleteFailed(false)
        setConfirming('delete')
      }}
      className={dangerButtonClass}
    >
      <BoIcon name="trash" size={16} />
      {t('class_group_actions.delete')}
    </button>
  )

  /* Retire and delete sit side by side and do very different things (§1). */
  const removeHint = canRetire && (
    <HelpHint what={t('help.cg_remove_what')} how={t('help.cg_remove_how')} />
  )

  const deleteConfirmation = confirming === 'delete' && (
    <Confirmation
      text={
        group.deleteBlocker === null
          ? t('class_group_actions.confirm_delete', { code: group.code })
          : t('class_group_actions.confirm_erase', {
              code: group.code,
              reason: t(`class_groups.delete_blocker_${group.deleteBlocker}`),
            })
      }
      pending={pending}
      onConfirm={() => void remove()}
      onCancel={() => setConfirming(null)}
    />
  )

  const deleteRefusalLine = deleteFailed && (
    <p role="alert" className="mt-3 text-sm text-red-700">
      {t('catalog_errors.generic')}
    </p>
  )

  const errorLine = error && (
    <p role="alert" className="mt-3 text-sm text-red-700">
      {t(`catalog_errors.${error}`)}
    </p>
  )

  if (!group.active) {
    if (!canRetire) return null
    return (
      <Card className="p-5">
        {confirming === 'restore' ? (
          <Confirmation
            text={t('class_group_actions.confirm_restore')}
            pending={pending}
            onConfirm={() => void setOnCatalog('restore')}
            onCancel={() => setConfirming(null)}
          />
        ) : confirming === 'delete' ? (
          deleteConfirmation
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                setError(null)
                setConfirming('restore')
              }}
              className={secondaryButtonClass}
            >
              <BoIcon name="check" size={16} />
              {t('class_group_actions.restore')}
            </button>
            {deleteButton}
            {removeHint}
          </div>
        )}
        {errorLine}
        {deleteRefusalLine}
        <Toast message={toast} onDismiss={() => setToast(null)} />
      </Card>
    )
  }

  function saved() {
    setEditing(false)
    setToast(t('class_group_actions.saved'))
    router.refresh()
  }

  function siblingsOpened(_id: string, outcome: ClassGroupFormOutcome) {
    setOpeningSibling(false)
    setToast(
      outcome.count > 1
        ? t(
            outcome.status === 'draft' ? 'class_groups.created_many_draft' : 'class_groups.created_many_open',
            { count: outcome.count },
          )
        : t(outcome.status === 'draft' ? 'class_groups.created_draft' : 'class_groups.created_open'),
    )
    router.refresh()
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-center gap-2">
        {next && confirming !== 'advance' && (
          <button
            type="button"
            disabled={missingDates || pending}
            onClick={() => {
              setError(null)
              setConfirming('advance')
            }}
            className={primaryButtonClass}
          >
            <BoIcon name="check" size={16} />
            {t(`class_group_actions.advance_${next}`)}
          </button>
        )}
        <button
          type="button"
          onClick={() => setEditing('all')}
          className={secondaryButtonClass}
        >
          <BoIcon name="edit" size={16} />
          {t('class_group_actions.edit')}
        </button>
        {canRetire && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              setError(null)
              setConfirming('retire')
            }}
            className={dangerButtonClass}
          >
            <BoIcon name="close" size={16} />
            {t('class_group_actions.retire')}
          </button>
        )}
        {deleteButton}
        {removeHint}
      </div>

      {deleteConfirmation}

      {next && confirming === 'advance' && (
        <Confirmation
          text={t(`class_group_actions.confirm_${next}`)}
          pending={pending}
          onConfirm={() => void advance(next)}
          onCancel={() => setConfirming(null)}
        />
      )}

      {confirming === 'retire' && (
        <div className="mt-3">
          <RetireConfirmation
            kind="class_group"
            id={group.id}
            text={t('class_group_actions.confirm_retire')}
            pending={pending}
            onConfirm={() => void setOnCatalog('retire')}
            onCancel={() => setConfirming(null)}
          />
        </div>
      )}

      {next && missingDates && (
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
          <BoIcon name="alert" size={14} className="mt-0.5 shrink-0" />
          {t('class_groups.missing_to_publish')}
        </p>
      )}

      {errorLine}
      {deleteRefusalLine}

      <p className="mt-3 text-xs text-muted-foreground">{t('class_group_actions.forward_only')}</p>

      {/* A schedule selling well (OOC-217): more seats in this class group, or
          more class groups at this hour — both existing paths, side by side. */}
      {canOpenSibling(group) && (
        <div className="mt-4 flex flex-col gap-2 border-t border-line pt-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            {t('class_group_actions.grow_title')}
            <HelpHint what={t('help.cg_grow_what')} how={t('help.cg_grow_how')} />
          </p>
          <div className="flex flex-wrap gap-2">
            {/* Without the periods and courses the wizard could not keep the source's. */}
            {periods.length > 0 && courses.length > 0 && (
              <button type="button" onClick={() => setOpeningSibling(true)} className={secondaryButtonClass}>
                <BoIcon name="plus" size={16} />
                {t('class_group_actions.open_sibling')}
              </button>
            )}
            <button type="button" onClick={() => setEditing('capacity')} className={secondaryButtonClass}>
              <BoIcon name="seat" size={16} />
              {t('class_group_actions.raise_capacity')}
            </button>
          </div>
        </div>
      )}

      <OpenSiblingSheet
        source={openingSibling ? group : null}
        courses={courses}
        periods={periods}
        teachers={teachers}
        onDone={siblingsOpened}
        onClose={() => setOpeningSibling(false)}
      />

      <Sheet
        open={editing !== false}
        onOpenChange={(open) => {
          if (!open) setEditing(false)
        }}
      >
        <SheetContent
          side="right"
          closeLabel={t('class_group_actions.close')}
          // "Ampliar vacantes" puts the cursor on the seats itself (OOC-217).
          onOpenAutoFocus={(event) => {
            if (editing === 'capacity') event.preventDefault()
          }}
          className="w-full gap-0 overflow-y-auto bg-white p-0 sm:max-w-xl"
        >
          {/* The form carries its own visible title; this one names the
              dialog for assistive technology. */}
          <SheetHeader className="sr-only">
            <SheetTitle>{t('class_group_actions.edit')}</SheetTitle>
            <SheetDescription>{`${group.courseName} · ${group.code}`}</SheetDescription>
          </SheetHeader>
          <div className="p-4 pt-14">
            {/* The sheet unmounts its content when closed, so every opening
                starts from the props on screen; the key covers a refresh that
                lands while it is open. Edit mode never shows the period
                picker, so it needs no periods. */}
            <ClassGroupForm
              key={editBaseline(group)}
              mode="edit"
              courses={courses}
              periods={[]}
              teachers={teachers}
              initial={group}
              focus={editing === 'capacity' ? 'capacity' : undefined}
              onDone={saved}
              onCancel={() => setEditing(false)}
            />
          </div>
        </SheetContent>
      </Sheet>

      <Toast message={toast} onDismiss={() => setToast(null)} />
    </Card>
  )
}

/** The inline "are you sure" every action on this card goes through. */
function Confirmation({
  text,
  pending,
  onConfirm,
  onCancel,
}: {
  text: string
  pending: boolean
  onConfirm: () => void
  onCancel: () => void
}) {
  const t = useTranslations('bo')
  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg border border-line bg-sky-soft px-4 py-3">
      <p className="text-sm text-ink">{text}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={pending} onClick={onConfirm} className={primaryButtonClass}>
          {t('class_group_actions.confirm')}
        </button>
        <button type="button" disabled={pending} onClick={onCancel} className={secondaryButtonClass}>
          {t('class_group_actions.cancel')}
        </button>
      </div>
    </div>
  )
}
