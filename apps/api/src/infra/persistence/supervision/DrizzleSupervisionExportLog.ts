import { auditLog } from "@ooc/db";
import type { ISupervisionExportLog, SupervisionExportView } from "@ooc/domain";
import type { Db } from "@/infra/db/client.js";

/** `audit_log.target_id` of a supervision export: the view taken out. */
export const supervisionExportTarget = (view: SupervisionExportView) => `supervision_export:${view}`;

/** The entry an export writes before its first row leaves (OOC-179). */
export class DrizzleSupervisionExportLog implements ISupervisionExportLog {
  constructor(private readonly db: Db) {}

  async record(input: {
    actorId: string;
    view: SupervisionExportView;
    filters: Record<string, string>;
    rowCount: number;
  }): Promise<void> {
    await this.db.insert(auditLog).values({
      actorId: input.actorId,
      action: "supervision.exported",
      targetId: supervisionExportTarget(input.view),
      metadata: { view: input.view, ...input.filters, rowCount: input.rowCount },
    });
  }
}
