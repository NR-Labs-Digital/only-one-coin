import { supervisionReportEmail, type SupervisionReportData } from "@ooc/domain";
import { describe, expect, it } from "vitest";

const data: SupervisionReportData = {
  teacherName: "Ana Pérez",
  teacherFirstName: "Ana",
  month: "2026-11",
  modules: [],
  cards: [],
  summary: { strengths: [], workOn: [] },
};

describe("supervisionReportEmail (OOC-177)", () => {
  it("writes the report's e-mail to the address, in es-PE, keyed by report, address and attempt", () => {
    const email = supervisionReportEmail({ reportId: "r1", data, to: " Ana@Mail.com ", attempt: 2 });
    expect(email).toEqual({
      templateKey: "supervision_report",
      to: "Ana@Mail.com",
      locale: "es-PE",
      vars: { recipientName: "Ana", teacherName: "Ana Pérez", month: "2026-11" },
      dedupeKey: "supervision_report:r1:ana@mail.com:2",
    });
  });
});
