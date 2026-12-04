import { almostFullEmails, isAlmostFull, type AlmostFullClassGroupFacts } from "@ooc/domain";
import { renderEmail } from "@ooc/notifications";
import { describe, expect, it } from "vitest";

/** OOC-216: the almost-full rule, the staff e-mail it writes, and how that e-mail reads. */

const FACTS: AlmostFullClassGroupFacts = {
  classGroupId: "cg-1",
  code: "A-00042",
  courseName: "Inglés Básico",
  periodName: "2027-I",
  slots: [
    { weekday: "mon", startTime: "19:00", endTime: "20:30" },
    { weekday: "wed", startTime: "19:00", endTime: "20:30" },
  ],
  seatsTaken: 24,
  capacity: 30,
  percent: 80,
  classGroupUrl: "https://backoffice.test/backoffice/class-groups/cg-1",
};

describe("isAlmostFull", () => {
  it("is reached at the percentage, inclusive, in integers", () => {
    expect(isAlmostFull({ seatsTaken: 23, seatsOver: 0, capacity: 30, percent: 80 })).toBe(false);
    expect(isAlmostFull({ seatsTaken: 24, seatsOver: 0, capacity: 30, percent: 80 })).toBe(true);
    // 2 of 3 is 66.66…%: below 67, at 66.
    expect(isAlmostFull({ seatsTaken: 2, seatsOver: 0, capacity: 3, percent: 67 })).toBe(false);
    expect(isAlmostFull({ seatsTaken: 2, seatsOver: 0, capacity: 3, percent: 66 })).toBe(true);
  });

  it("counts the seats above capacity", () => {
    expect(isAlmostFull({ seatsTaken: 20, seatsOver: 4, capacity: 30, percent: 80 })).toBe(true);
  });

  it("at 100% means only full", () => {
    expect(isAlmostFull({ seatsTaken: 29, seatsOver: 0, capacity: 30, percent: 100 })).toBe(false);
    expect(isAlmostFull({ seatsTaken: 30, seatsOver: 0, capacity: 30, percent: 100 })).toBe(true);
  });
});

describe("almostFullEmails", () => {
  it("writes one es-PE e-mail per account, keyed by class group, round and account", () => {
    const emails = almostFullEmails(
      FACTS,
      [
        { userId: "u1", email: "lucia@example.com", name: "Lucía Ramírez" },
        { userId: "u2", email: "rick@example.com", name: "Rick" },
      ],
      "1796400000000",
    );
    expect(emails).toHaveLength(2);
    expect(emails[0]).toMatchObject({
      templateKey: "class_group_almost_full",
      to: "lucia@example.com",
      locale: "es-PE",
      dedupeKey: "class_group_almost_full:cg-1:1796400000000:u1",
      vars: { recipientName: "Lucía", classGroupCode: "A-00042", seatsTaken: 24, capacity: 30, percent: 80 },
    });
    expect(emails[1]!.dedupeKey).toBe("class_group_almost_full:cg-1:1796400000000:u2");
  });

  it("writes nothing when nobody holds the permission", () => {
    expect(almostFullEmails(FACTS, [], "1")).toEqual([]);
  });
});

describe("the class_group_almost_full e-mail", () => {
  const [email] = almostFullEmails(FACTS, [{ userId: "u1", email: "lucia@example.com", name: "Lucía" }], "1");

  it("writes the schedule out in the reader's language, with the link as its button", () => {
    const es = renderEmail({ ...email!, locale: "es-PE" });
    expect(es.subject).toContain("A-00042");
    expect(es.text).toContain("lunes 19:00–20:30, miércoles 19:00–20:30");
    expect(es.text).toContain("24 de 30");
    expect(es.html).toContain('href="https://backoffice.test/backoffice/class-groups/cg-1"');

    const en = renderEmail({ ...email!, locale: "en" });
    expect(en.text).toContain("Monday 19:00–20:30, Wednesday 19:00–20:30");
    const pt = renderEmail({ ...email!, locale: "pt-BR" });
    expect(pt.text).toContain("segunda-feira 19:00–20:30");
  });

  it("says there is no schedule rather than an empty one", () => {
    const es = renderEmail({ ...email!, vars: { ...email!.vars, slots: [] } } as never);
    expect(es.text).toContain("sin horario registrado");
  });
});
