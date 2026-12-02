"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { fetchSupervisorSupervisions } from "@/lib/backoffice/supervision-metrics-client";
import {
  moduleLabelOf,
  type SupervisionLine,
} from "@/lib/backoffice/supervision-metrics-shared";
import { slotsLabel } from "@/lib/backoffice/schedule";
import { formatDate, formatMonthLong, type Locale } from "@/lib/format";
import {
  StatusBadge,
  TableShell,
  tdClass,
  thClass,
} from "@/components/backoffice/ui";
import { HelpHint } from "@/components/backoffice/help-hint";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/**
 * A supervisor's supervisions of a month (OOC-175): date, teacher, module,
 * schedule and whether it has written feedback — never a score. On a phone
 * the table stacks into cards (TableShell).
 */
export function SupervisionLines({ items }: { items: SupervisionLine[] }) {
  const t = useTranslations("bo");
  const locale = useLocale() as Locale;
  const columns = [
    t("supervision.col_date"),
    t("supervision.col_teacher"),
    t("supervision.module"),
    t("supervision.col_schedule"),
    t("supervision.col_feedback"),
  ];

  function moduleText(item: SupervisionLine): string {
    const label = moduleLabelOf(item);
    if (label.kind === "full_course") return t("supervision.full_course");
    if (label.kind === "module")
      return t("supervision.module_n", { n: label.n });
    return t("supervision.no_module");
  }

  return (
    <TableShell columns={columns}>
      <thead>
        <tr>
          {columns.map((column, index) => (
            <th key={column} className={thClass}>
              {index === columns.length - 1 ? (
                <span className="inline-flex items-center gap-1.5">
                  {column}
                  <HelpHint
                    what={t("help.supervision_feedback_col_what")}
                    how={t("help.supervision_feedback_col_how")}
                  />
                </span>
              ) : (
                column
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {items.map((item) => (
          <tr key={item.id}>
            <td className={`${tdClass} whitespace-nowrap`}>
              {formatDate(item.sessionDate, locale)}
            </td>
            <td className={tdClass}>{item.teacherName}</td>
            <td className={tdClass}>{moduleText(item)}</td>
            <td className={tdClass}>
              {item.slots.length > 0
                ? slotsLabel(item.slots, t)
                : t("supervision.no_schedule")}
            </td>
            <td className={tdClass}>
              <StatusBadge
                tone={item.hasFeedback ? "success" : "neutral"}
                label={t(
                  item.hasFeedback
                    ? "supervision.with_feedback"
                    : "supervision.without_feedback",
                )}
              />
            </td>
          </tr>
        ))}
      </tbody>
    </TableShell>
  );
}

/** The list of one supervisor's month, read when the dialog opens. */
export function SupervisorDialog({
  supervisor,
  month,
  onClose,
}: {
  /** Null keeps the dialog closed. */
  supervisor: { userId: string; name: string } | null;
  month: string;
  onClose: () => void;
}) {
  const t = useTranslations("bo");
  const locale = useLocale() as Locale;
  // undefined while loading, null when the read failed.
  const [items, setItems] = useState<SupervisionLine[] | null | undefined>(
    undefined,
  );

  useEffect(() => {
    if (!supervisor) return;
    let live = true;
    setItems(undefined);
    void fetchSupervisorSupervisions(supervisor.userId, month).then(
      (result) => {
        if (live) setItems(result);
      },
    );
    return () => {
      live = false;
    };
  }, [supervisor, month]);

  return (
    <Dialog
      open={supervisor !== null}
      onOpenChange={(open) => !open && onClose()}
    >
      <DialogContent
        closeLabel={t("supervision.pyramid.close_dialog")}
        className="max-h-[85vh] overflow-y-auto bg-white sm:max-w-4xl"
      >
        <DialogHeader className="gap-2 border-b border-line p-5 pr-14">
          <DialogTitle className="text-base font-semibold text-ink">
            {supervisor?.name ?? ""}
          </DialogTitle>
          <DialogDescription>
            {t("supervision.metrics.dialog_description", {
              month: formatMonthLong(month, locale),
            })}
          </DialogDescription>
        </DialogHeader>
        <div className="p-5">
          {items === undefined ? (
            <p className="text-sm text-muted-foreground">
              {t("supervision.metrics.dialog_loading")}
            </p>
          ) : items === null ? (
            <p role="alert" className="text-sm font-semibold text-danger">
              {t("supervision.metrics.dialog_error")}
            </p>
          ) : items.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("supervision.metrics.dialog_empty")}
            </p>
          ) : (
            // The dialog is portaled out of the page's container: it declares its own, so the table
            // still stacks into cards on a phone (TableShell, `@container page`).
            <div className="@container/page min-w-0">
              <SupervisionLines items={items} />
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
