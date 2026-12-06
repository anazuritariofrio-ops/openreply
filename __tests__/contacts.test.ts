// MEJORA (MEJORAS.md): Contacts page and Excel export.
import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";

vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/tracking/server", () => ({
  hashRecipientId: (id: string) => `h:${id}`,
}));

import {
  groupContacts,
  filterContacts,
  attachAnswers,
  type ContactLogRow,
  type ContactConversationRow,
} from "../lib/contacts/contacts";
import { safeCell, buildContactsWorkbook } from "../lib/contacts/excel";

function row(over: Partial<ContactLogRow>): ContactLogRow {
  return {
    commenterId: "u1",
    commenterName: "maria",
    commentText: "INFO",
    matchedKeyword: "INFO",
    status: "SENT",
    createdAt: new Date("2026-12-01T10:00:00Z"),
    instagramAccountId: "acc1",
    accountUsername: "anazurita.pastry",
    campaignName: "Curso",
    ...over,
  };
}

describe("groupContacts", () => {
  it("merges rows of the same person and keeps the newest name and message", () => {
    const contacts = groupContacts(
      [
        row({ createdAt: new Date("2026-12-03T10:00:00Z"), commenterName: "maria_new", commentText: "PRECIO", matchedKeyword: "PRECIO", campaignName: "Tartas" }),
        row({}),
        row({ status: "FAILED", createdAt: new Date("2026-12-02T10:00:00Z") }),
      ],
      new Map([["h:u1", 3]])
    );
    expect(contacts).toHaveLength(1);
    const c = contacts[0];
    expect(c.username).toBe("maria_new");
    expect(c.lastMessage).toBe("PRECIO");
    expect(c.interactions).toBe(3);
    expect(c.messagesSent).toBe(2);
    expect(c.linkClicks).toBe(3);
    expect(c.campaigns.sort()).toEqual(["Curso", "Tartas"]);
    expect(c.keywords.sort()).toEqual(["INFO", "PRECIO"]);
    expect(c.firstSeen.toISOString()).toBe("2026-12-01T10:00:00.000Z");
    expect(c.lastSeen.toISOString()).toBe("2026-12-03T10:00:00.000Z");
  });

  it("keeps different people apart, newest first", () => {
    const contacts = groupContacts([
      row({ commenterId: "u1" }),
      row({ commenterId: "u2", commenterName: "pedro", createdAt: new Date("2026-12-05T10:00:00Z") }),
    ]);
    expect(contacts.map((c) => c.username)).toEqual(["pedro", "maria"]);
    expect(contacts[1].linkClicks).toBe(0);
  });
});

describe("filterContacts", () => {
  const contacts = groupContacts([
    row({ commenterId: "u1" }),
    row({ commenterId: "u2", commenterName: "Pedro", campaignName: "Tartas", commentText: "hola" }),
  ]);
  it("matches username ignoring case and a leading @", () => {
    expect(filterContacts(contacts, "@pedro").map((c) => c.username)).toEqual(["Pedro"]);
  });
  it("matches campaign names", () => {
    expect(filterContacts(contacts, "tartas")).toHaveLength(1);
  });
  it("returns everything for an empty search", () => {
    expect(filterContacts(contacts, "  ")).toHaveLength(2);
  });
});

describe("Excel export", () => {
  it("neutralises text that a spreadsheet would run as a formula", () => {
    expect(safeCell("=HYPERLINK(\"x\")")).toBe("'=HYPERLINK(\"x\")");
    expect(safeCell("+1")).toBe("'+1");
    expect(safeCell("hola")).toBe("hola");
  });

  it("writes one row per contact under the header", async () => {
    const contacts = groupContacts([row({ commentText: "=1+1" })]);
    const labels = {
      username: "Usuario", profile: "Perfil", account: "Cuenta", firstSeen: "Primera",
      lastSeen: "Última", interactions: "Interacciones", messagesSent: "DMs",
      linkClicks: "Clics", campaigns: "Campañas", keywords: "Palabras",
      lastMessage: "Mensaje", instagramUserId: "ID",
      questionStatus: "Preguntas", statusAnswering: "Respondiendo",
      statusCompleted: "Completadas", statusClosed: "Cerrada",
    };
    const file = await buildContactsWorkbook(contacts, labels);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet("Contactos")!;
    expect(sheet.rowCount).toBe(2);
    expect(sheet.getRow(1).getCell(1).value).toBe("Usuario");
    expect(sheet.getRow(2).getCell(1).value).toBe("@maria");
    expect(sheet.getRow(2).getCell(11).value).toBe("'=1+1");
  });
});

describe("attachAnswers (Mejora 2)", () => {
  const now = new Date("2026-12-08T12:00:00Z");
  function conv(over: Partial<ContactConversationRow>): ContactConversationRow {
    return {
      instagramAccountId: "acc1",
      commenterId: "u1",
      campaignName: "Curso",
      status: "OPEN",
      expiresAt: new Date("2026-12-09T00:00:00Z"),
      createdAt: new Date("2026-12-08T10:00:00Z"),
      answers: [],
      ...over,
    };
  }

  it("adds answers in question order and the status", () => {
    const [c] = attachAnswers(
      groupContacts([row({})]),
      [conv({ status: "COMPLETED", answers: [
        { questionIndex: 1, question: "Ciudad?", answer: "Quito" },
        { questionIndex: 0, question: "Nombre?", answer: "Maria" },
      ] })],
      now
    );
    expect(c.answers.map((a) => a.answer)).toEqual(["Maria", "Quito"]);
    expect(c.questionStatus).toBe("completed");
  });

  it("shows an open conversation past 24 hours as closed", () => {
    const [c] = attachAnswers(
      groupContacts([row({})]),
      [conv({ expiresAt: new Date("2026-12-08T11:00:00Z") })],
      now
    );
    expect(c.questionStatus).toBe("closed");
  });

  it("does not mix people or accounts", () => {
    const [c] = attachAnswers(
      groupContacts([row({})]),
      [conv({ commenterId: "u2" }), conv({ instagramAccountId: "acc2" })],
      now
    );
    expect(c.questionStatus).toBeNull();
    expect(c.answers).toEqual([]);
  });

  it("finds a contact by an answer and exports one column per question", async () => {
    const contacts = attachAnswers(
      groupContacts([row({}), row({ commenterId: "u2", commenterName: "pedro" })]),
      [conv({ answers: [{ questionIndex: 0, question: "Ciudad?", answer: "Cuenca" }] })],
      now
    );
    expect(filterContacts(contacts, "cuenca").map((c) => c.username)).toEqual(["maria"]);

    const file = await buildContactsWorkbook(contacts, {
      username: "U", profile: "P", account: "A", firstSeen: "F", lastSeen: "L",
      interactions: "I", messagesSent: "D", linkClicks: "C", campaigns: "Ca",
      keywords: "K", lastMessage: "M", instagramUserId: "ID",
      questionStatus: "Preguntas", statusAnswering: "Respondiendo",
      statusCompleted: "Completadas", statusClosed: "Cerrada",
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(file as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet("Contactos")!;
    expect(sheet.getRow(1).getCell(13).value).toBe("Preguntas");
    expect(sheet.getRow(1).getCell(14).value).toBe("Ciudad?");
    const maria = [2, 3].map((r) => sheet.getRow(r)).find((r) => r.getCell(1).value === "@maria")!;
    expect(maria.getCell(13).value).toBe("Respondiendo");
    expect(maria.getCell(14).value).toBe("Cuenca");
  });
});
