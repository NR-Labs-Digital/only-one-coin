import { EMAIL_TEMPLATE_KEYS, LocaleSchema, type EmailTemplateVars, type Locale } from "@ooc/domain";
import { LOCALE_CATALOGS, TemplateRenderError, renderEmail, type OutgoingEmail } from "@ooc/notifications";
import { describe, expect, it } from "vitest";

/**
 * The e-mail templates versioned in packages/notifications (apps/api/CLAUDE.md,
 * "Notificações"). What typecheck cannot promise: that the three locale files
 * carry the same keys in both directions (CLAUDE.md §4), that every
 * placeholder a template uses has a value, and that a var can never inject
 * markup into the HTML.
 */

const LOT_ITEMS = [
  { studentName: "Rosa Quispe", courseName: "Inglés Básico", startsOn: "2026-10-05T05:00:00.000Z" },
  { studentName: "Luis Quispe", courseName: "Francés Kids", startsOn: "2026-10-12T05:00:00.000Z" },
];

const SAMPLE_VARS: EmailTemplateVars = {
  enrollment_received: {
    recipientName: "Rosa",
    studentName: "Rosa Quispe",
    courseName: "Inglés Básico",
    startsOn: "2026-10-05T05:00:00.000Z",
    amountCents: 25000,
  },
  payment_under_review: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico" },
  payment_approved: {
    recipientName: "Rosa",
    studentName: "Rosa Quispe",
    courseName: "Inglés Básico",
    startsOn: "2026-10-05T05:00:00.000Z",
  },
  payment_rejected: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico" },
  lot_enrollment_received: { recipientName: "Carmen", items: LOT_ITEMS, amountCents: 50000 },
  lot_payment_under_review: { recipientName: "Carmen", items: LOT_ITEMS },
  lot_payment_approved: { recipientName: "Carmen", items: LOT_ITEMS },
  lot_payment_rejected: { recipientName: "Carmen", items: LOT_ITEMS },
  procedure_payment_under_review: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico" },
  procedure_payment_approved: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico" },
  procedure_payment_rejected: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico" },
  monthly_payment_under_review: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico", modules: "2, 3" },
  monthly_payment_approved: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico", modules: "2, 3" },
  monthly_payment_rejected: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico", modules: "2, 3" },
  monthly_module_due: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico", module: 2 },
  enrollment_freeze_reengagement: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico", months: 3 },
  student_survey_open: {
    recipientName: "Rosa",
    studentName: "Rosa Quispe",
    courseName: "Inglés Básico",
    teacherName: "Ana Torres",
    closesAt: "2026-12-18T14:00:00.000Z",
    surveyUrl: "https://example.com/portal/surveys",
  },
  course_ending_renewal: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico", endsOn: "2026-12-15T05:00:00.000Z" },
  grade_posted: {
    recipientName: "Rosa",
    studentName: "Rosa Quispe",
    courseName: "Inglés Básico",
    grade: 13.5,
    passingGrade: 14,
  },
  grade_did_not_sit: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico" },
  grade_corrected: {
    recipientName: "Rosa",
    studentName: "Rosa Quispe",
    courseName: "Inglés Básico",
    grade: 14.25,
    passingGrade: 14,
  },
  grade_corrected_did_not_sit: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico" },
  grade_updated: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico", grade: 15.5, passingGrade: 14 },
  grade_updated_did_not_sit: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico" },
  grade_official: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico", grade: 15.5, passingGrade: 14 },
  grade_official_did_not_sit: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico" },
  enrollment_certificate_issued: {
    recipientName: "Rosa",
    studentName: "Rosa Quispe",
    courseName: "Inglés Básico",
    code: "OOC-7K4M-9QX2",
  },
  certificate_issued: { recipientName: "Rosa", studentName: "Rosa Quispe", courseName: "Inglés Básico", code: "OOC-7K4M-9QX2" },
  complaint_filed: {
    recipientName: "Rosa",
    code: "2026-000001",
    filedAt: "2026-11-24T15:30:00.000Z",
    kind: "grievance",
    legalName: "ONLY ONE ACADEMY SAC",
    ruc: "20615261271",
    supplierAddress: "Av. Siempre Viva 123, Lima",
    consumerName: "Rosa Quispe Mamani",
    nationalIdType: "DNI",
    nationalId: "41234567",
    address: "Jr. Puno 10, Cercado, Lima, Lima",
    phone: "987654321",
    email: "rosa@example.com",
    guardianName: null,
    guardianNationalIdType: null,
    guardianNationalId: null,
    goodType: "service",
    amountCents: null,
    purchasedOn: null,
    description: "Atención por WhatsApp.",
    detail: "Nadie respondió mis mensajes.",
    request: "Que me respondan.",
  },
  complaint_answered: {
    recipientName: "Rosa",
    code: "2026-000001",
    filedAt: "2026-11-24T15:30:00.000Z",
    kind: "grievance",
    legalName: "ONLY ONE ACADEMY SAC",
    ruc: "20615261271",
    answer: "Lo sentimos.\nYa respondimos tus mensajes.",
  },
  supervision_report: { recipientName: "Ana", teacherName: "Ana Pérez", month: "2026-11" },
  portal_credentials: {
    recipientName: "Rosa",
    loginEmail: "rosa.quispe@gmail.com",
    accessUrl: "https://aula.onlyonecoin.edu.pe/portal",
  },
  portal_password_reset: {
    recipientName: "Ana Quispe",
    resetUrl: "https://student.onlyonecoin.edu.pe/access/abc123",
  },
  class_group_almost_full: {
    recipientName: "Rosa",
    courseName: "Inglés Básico",
    classGroupCode: "A-00042",
    periodName: "2027-I",
    slots: [{ weekday: "tue", startTime: "18:00", endTime: "19:30" }],
    seatsTaken: 24,
    capacity: 30,
    percent: 80,
    classGroupUrl: "https://backoffice.onlyonecoin.edu.pe/backoffice/class-groups/abc123",
  },
  staff_invite: {
    recipientName: "Rosa Quispe",
    accessUrl: "https://backoffice.onlyonecoin.edu.pe/backoffice/invite/abc123",
  },
  staff_password_reset: {
    recipientName: "Rosa Quispe",
    resetUrl: "https://backoffice.onlyonecoin.edu.pe/backoffice/reset-password/abc123",
  },
  email_verification_code: { recipientName: "Rosa", code: "042137" },
  staff_mfa_code: { recipientName: "Rosa Quispe", code: "042137" },
};

const LOCALES = LocaleSchema.options;

function sample<K extends keyof EmailTemplateVars>(templateKey: K, locale: Locale): OutgoingEmail {
  return { to: "rosa.quispe@gmail.com", templateKey, locale, vars: SAMPLE_VARS[templateKey] } as OutgoingEmail;
}

/** Every key path in a JSON value, arrays by index. */
function keyPaths(value: unknown, prefix = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((item, i) => keyPaths(item, `${prefix}[${i}]`));
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, child]) => keyPaths(child, prefix ? `${prefix}.${key}` : key));
  }
  return [prefix];
}

describe("e-mail locale files", () => {
  it("carry exactly the same keys in all three locales", () => {
    const reference = keyPaths(LOCALE_CATALOGS["es-PE"]).sort();
    for (const locale of LOCALES) {
      expect(keyPaths(LOCALE_CATALOGS[locale]).sort(), locale).toEqual(reference);
    }
  });

  it("have a template for every key the domain can emit, and nothing else", () => {
    for (const locale of LOCALES) {
      expect(Object.keys(LOCALE_CATALOGS[locale].templates).sort()).toEqual([...EMAIL_TEMPLATE_KEYS].sort());
    }
  });
});

describe("renderEmail", () => {
  for (const templateKey of EMAIL_TEMPLATE_KEYS) {
    for (const locale of LOCALES) {
      it(`renders ${templateKey} in ${locale} with every placeholder filled`, () => {
        const rendered = renderEmail(sample(templateKey, locale));

        expect(rendered.subject.length).toBeGreaterThan(0);
        for (const part of [rendered.subject, rendered.text, rendered.html]) {
          expect(part).not.toMatch(/\{\w+\}/);
        }
        expect(rendered.html).toContain(`lang="${locale}"`);
      });
    }
  }

  it("puts the verification code in the subject and body, in every locale", () => {
    for (const locale of LOCALES) {
      const rendered = renderEmail(sample("email_verification_code", locale));
      expect(rendered.subject).toContain("042137");
      expect(rendered.text).toContain("042137");
      expect(rendered.html).toContain("042137");
    }
  });

  it("formats money as PEN and the start date in America/Lima, in the reader's locale", () => {
    const es = renderEmail(sample("enrollment_received", "es-PE"));
    expect(es.text).toContain("S/");
    expect(es.text).toContain("250.00");
    // 05:00Z is midnight in Lima — still the 5th there.
    expect(es.text).toContain("5 de octubre de 2026");

    const en = renderEmail(sample("enrollment_received", "en"));
    expect(en.text).toContain("October 5, 2026");
  });

  it("escapes vars in the HTML so a name cannot inject markup", () => {
    const email = {
      to: "x@gmail.com",
      templateKey: "payment_rejected",
      locale: "es-PE",
      vars: { recipientName: "<script>alert(1)</script>", studentName: "A & B", courseName: '"Curso"' },
    } as OutgoingEmail;

    const { html } = renderEmail(email);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("A &amp; B");
  });

  it("refuses a button URL that is not http(s)", () => {
    const email = {
      ...sample("portal_credentials", "es-PE"),
      vars: { ...SAMPLE_VARS.portal_credentials, accessUrl: "javascript:alert(1)" },
    } as OutgoingEmail;

    expect(() => renderEmail(email)).toThrow(TemplateRenderError);
  });

  it("refuses to send a template with a placeholder left unfilled", () => {
    const email = {
      to: "x@gmail.com",
      templateKey: "payment_rejected",
      locale: "es-PE",
      vars: { recipientName: "Rosa", studentName: "Rosa Quispe" },
    } as OutgoingEmail;

    expect(() => renderEmail(email)).toThrow(TemplateRenderError);
  });
});

describe("supervision_report (OOC-177)", () => {
  it("names the teacher and the month, written out in the reader's language", () => {
    expect(renderEmail(sample("supervision_report", "es-PE")).subject).toBe("Reporte de supervisión · Ana Pérez · noviembre de 2026");
    expect(renderEmail(sample("supervision_report", "pt-BR")).subject).toBe("Relatório de supervisão · Ana Pérez · novembro de 2026");
    expect(renderEmail(sample("supervision_report", "en")).subject).toBe("Supervision report · Ana Pérez · November 2026");
    expect(renderEmail(sample("supervision_report", "es-PE")).text).toContain("Hola, Ana:");
  });

  it("refuses a month that is not YYYY-MM", () => {
    const email = sample("supervision_report", "es-PE");
    expect(() => renderEmail({ ...email, vars: { ...email.vars, month: "noviembre" } } as OutgoingEmail)).toThrow(TemplateRenderError);
  });
});

describe("grade_posted (OOC-38)", () => {
  it("writes the grade and the pass mark in the reader's convention", () => {
    expect(renderEmail(sample("grade_posted", "es-PE")).text).toContain("13.5");
    expect(renderEmail(sample("grade_posted", "pt-BR")).text).toContain("13,5");
    expect(renderEmail(sample("grade_posted", "en")).subject).toBe("Final grade for Inglés Básico: 13.5 (in review)");
    expect(renderEmail(sample("grade_posted", "es-PE")).text).toContain("14");
  });
});

describe("grade_corrected (OOC-102)", () => {
  it("says the grade was corrected and gives the new one in the reader's convention", () => {
    expect(renderEmail(sample("grade_corrected", "en")).subject).toBe("Corrected grade for Inglés Básico: 14.25");
    expect(renderEmail(sample("grade_corrected", "pt-BR")).text).toContain("14,25");
    expect(renderEmail(sample("grade_corrected", "es-PE")).text).toContain("corrigió");
  });
});

describe("lot e-mails (OOC-158)", () => {
  it("lists every enrollment of the lot, each with its own formatted date", () => {
    const es = renderEmail(sample("lot_enrollment_received", "es-PE"));
    expect(es.text).toContain("• Rosa Quispe en Inglés Básico, con inicio de clases el 5 de octubre de 2026.");
    expect(es.text).toContain("• Luis Quispe en Francés Kids, con inicio de clases el 12 de octubre de 2026.");
    expect(es.text).toContain("500.00");
    expect(es.html.match(/<li /g)).toHaveLength(2);

    const en = renderEmail(sample("lot_payment_approved", "en"));
    expect(en.text).toContain("Luis Quispe in Francés Kids: classes start on October 12, 2026.");
  });

  it("escapes the list's vars in the HTML", () => {
    const email = {
      ...sample("lot_payment_rejected", "es-PE"),
      vars: { recipientName: "Carmen", items: [{ studentName: "<b>X</b>", courseName: "A & B", startsOn: LOT_ITEMS[0]!.startsOn }] },
    } as OutgoingEmail;
    const { html } = renderEmail(email);
    expect(html).not.toContain("<b>X</b>");
    expect(html).toContain("A &amp; B");
  });

  it("refuses a list var that is not a list", () => {
    const email = { ...sample("lot_payment_approved", "es-PE"), vars: { recipientName: "Carmen", items: "x" } } as unknown as OutgoingEmail;
    expect(() => renderEmail(email)).toThrow(TemplateRenderError);
  });
});
