// MEJORA (MEJORAS.md): Excel (.xlsx) export of the Contacts page.

import ExcelJS from "exceljs";
import type { Contact } from "./contacts";

export interface ContactColumnLabels {
  username: string;
  profile: string;
  account: string;
  firstSeen: string;
  lastSeen: string;
  interactions: string;
  messagesSent: string;
  linkClicks: string;
  campaigns: string;
  keywords: string;
  lastMessage: string;
  instagramUserId: string;
  // MEJORA 2 (MEJORAS.md): campaign questions.
  questionStatus: string;
  statusAnswering: string;
  statusCompleted: string;
  statusClosed: string;
}

/**
 * Text that a spreadsheet would run as a formula (=, +, -, @ first) is
 * prefixed with an apostrophe. Comments are written by strangers, so this
 * stops "formula injection" when the file is opened.
 */
export function safeCell(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/** Every distinct question text, in first-seen order. */
export function questionColumns(contacts: Contact[]): string[] {
  const seen = new Set<string>();
  for (const c of contacts) for (const a of c.answers) seen.add(a.question);
  return [...seen];
}

export async function buildContactsWorkbook(
  contacts: Contact[],
  labels: ContactColumnLabels
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "OpenReply";
  const sheet = workbook.addWorksheet("Contactos", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  sheet.columns = [
    { header: labels.username, key: "username", width: 24 },
    { header: labels.profile, key: "profile", width: 40 },
    { header: labels.account, key: "account", width: 20 },
    { header: labels.firstSeen, key: "firstSeen", width: 20, style: { numFmt: "yyyy-mm-dd hh:mm" } },
    { header: labels.lastSeen, key: "lastSeen", width: 20, style: { numFmt: "yyyy-mm-dd hh:mm" } },
    { header: labels.interactions, key: "interactions", width: 14 },
    { header: labels.messagesSent, key: "messagesSent", width: 14 },
    { header: labels.linkClicks, key: "linkClicks", width: 14 },
    { header: labels.campaigns, key: "campaigns", width: 32 },
    { header: labels.keywords, key: "keywords", width: 20 },
    { header: labels.lastMessage, key: "lastMessage", width: 48 },
    { header: labels.instagramUserId, key: "instagramUserId", width: 22 },
    { header: labels.questionStatus, key: "questionStatus", width: 22 },
    // One column per question, in the order they were first answered.
    ...questionColumns(contacts).map((question, index) => ({
      header: safeCell(question),
      key: `q${index}`,
      width: 30,
    })),
  ];
  const questions = questionColumns(contacts);
  const statusLabel = {
    answering: labels.statusAnswering,
    completed: labels.statusCompleted,
    closed: labels.statusClosed,
  };
  sheet.getRow(1).font = { bold: true };
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: sheet.columns.length },
  };

  for (const c of contacts) {
    sheet.addRow({
      username: c.username ? `@${c.username}` : "",
      profile: c.username ? `https://www.instagram.com/${c.username}/` : "",
      account: `@${c.account}`,
      firstSeen: c.firstSeen,
      lastSeen: c.lastSeen,
      interactions: c.interactions,
      messagesSent: c.messagesSent,
      linkClicks: c.linkClicks,
      campaigns: safeCell(c.campaigns.join(", ")),
      keywords: safeCell(c.keywords.join(", ")),
      lastMessage: safeCell(c.lastMessage),
      // Stored as text: the id is longer than Excel's 15-digit number precision.
      instagramUserId: c.instagramUserId,
      questionStatus: c.questionStatus ? statusLabel[c.questionStatus] : "",
      ...Object.fromEntries(
        questions.map((question, index) => [
          `q${index}`,
          safeCell(
            c.answers
              .filter((a) => a.question === question)
              .map((a) => a.answer)
              .join(" | ")
          ),
        ])
      ),
    });
  }

  const data = await workbook.xlsx.writeBuffer();
  return Buffer.from(data);
}
