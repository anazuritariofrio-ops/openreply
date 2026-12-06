// MEJORA (MEJORAS.md): Contacts page and Excel export.
import { describe, it, expect, vi } from "vitest";
import ExcelJS from "exceljs";

vi.mock("@/lib/db/client", () => ({ prisma: {} }));
vi.mock("@/lib/tracking/server", () => ({
  hashRecipientId: (id: string) => `h:${id}`,
}));

import { groupContacts, filterContacts, type ContactLogRow } from "../lib/contacts/contacts";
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
