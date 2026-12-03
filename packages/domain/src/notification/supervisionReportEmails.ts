import type { SupervisionReportData } from "../supervision/report/SupervisionReport.js";
import type { EmailNotification } from "./EmailNotification.js";

/**
 * A teacher's monthly report by e-mail (OOC-177): one attempt to one address.
 * In es-PE, like every e-mail the platform sends outside the checkout. The
 * dedupe key names the report version, the address and the attempt, so the
 * same attempt is never written twice and a retry is a new attempt.
 */
export function supervisionReportEmail(input: {
  reportId: string;
  data: SupervisionReportData;
  to: string;
  attempt: number;
}): EmailNotification {
  const to = input.to.trim();
  return {
    templateKey: "supervision_report",
    to,
    locale: "es-PE",
    vars: { recipientName: input.data.teacherFirstName, teacherName: input.data.teacherName, month: input.data.month },
    dedupeKey: `supervision_report:${input.reportId}:${to.toLowerCase()}:${input.attempt}`,
  };
}
