'use client'

import { useTranslations } from 'next-intl'
import type { AcademicPeriodItem, ClassGroupItem, CourseRow, TeacherOption } from '@/lib/backoffice/types'
import { siblingPrefillOf } from '@/lib/backoffice/class-group-prefill'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { ClassGroupForm, type ClassGroupFormOutcome } from './class-group-form'

/**
 * "Abrir otra aula en este horario" (OOC-217): the new class group wizard in a
 * side sheet, filled in from `source`. Opened from the class group's page and
 * from a row of the list — both read the same component, so the shortcut is
 * the same wherever it is clicked. Closed while `source` is null.
 */
export function OpenSiblingSheet({
  source,
  courses,
  periods,
  teachers,
  onDone,
  onClose,
}: {
  source: ClassGroupItem | null
  courses: CourseRow[]
  periods: AcademicPeriodItem[]
  teachers: TeacherOption[] | null
  onDone: (id: string, outcome: ClassGroupFormOutcome) => void
  onClose: () => void
}) {
  const t = useTranslations('bo')
  return (
    <Sheet
      open={source !== null}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <SheetContent
        side="right"
        closeLabel={t('class_group_actions.close')}
        className="w-full gap-0 overflow-y-auto bg-white p-0 sm:max-w-xl"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{t('class_groups.sibling_title')}</SheetTitle>
          <SheetDescription>{source ? `${source.courseName} · ${source.code}` : ''}</SheetDescription>
        </SheetHeader>
        <div className="p-4 pt-14">
          {source && (
            <ClassGroupForm
              key={source.id}
              mode="create"
              courses={courses}
              periods={periods}
              teachers={teachers}
              prefill={siblingPrefillOf(source)}
              onDone={onDone}
              onCancel={onClose}
            />
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
