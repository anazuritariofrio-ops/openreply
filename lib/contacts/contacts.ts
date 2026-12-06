// MEJORA (MEJORAS.md): Contacts page and Excel export.
//
// A "contact" is one Instagram user who interacted with one connected account,
// built from the DM log. Nothing new is stored: the page and the export read
// the same rows DM Logs shows, grouped by person, and only from campaigns that
// have "save these people in Contacts" switched on.

import { prisma } from "@/lib/db/client";
import { hashRecipientId } from "@/lib/tracking/server";

// The Contacts page is for one creator's audience. A hard cap keeps a single
// request bounded even on a very busy account.
const MAX_LOG_ROWS = 50_000;

export interface ContactLogRow {
  commenterId: string;
  commenterName: string | null;
  commentText: string;
  matchedKeyword: string | null;
  status: string;
  createdAt: Date;
  instagramAccountId: string;
  accountUsername: string;
  campaignName: string;
}

export interface Contact {
  /** Instagram-scoped user id: stable even if the person changes username. */
  instagramUserId: string;
  username: string | null;
  account: string;
  /** Connected account (internal id), to match answers and clicks. */
  accountId: string;
  firstSeen: Date;
  lastSeen: Date;
  interactions: number;
  messagesSent: number;
  campaigns: string[];
  keywords: string[];
  lastMessage: string;
  linkClicks: number;
  /** Answers to campaign questions (Mejora 2), oldest campaign first. */
  answers: ContactAnswer[];
  /** Where the questions stand, or null if none were asked. */
  questionStatus: QuestionStatus | null;
}

export interface ContactAnswer {
  campaign: string;
  question: string;
  answer: string;
}

export type QuestionStatus = "answering" | "completed" | "closed";

export interface ContactConversationRow {
  instagramAccountId: string;
  commenterId: string;
  campaignName: string;
  status: string;
  expiresAt: Date;
  createdAt: Date;
  answers: { questionIndex: number; question: string; answer: string }[];
}

const STATUS_RANK: Record<QuestionStatus, number> = {
  closed: 0,
  completed: 1,
  answering: 2,
};

/**
 * MEJORA (MEJORAS.md): add each person's answers to their contact. A
 * conversation past its 24 hours counts as closed even before the worker
 * marks it, so the page never shows "answering" for a dead conversation.
 */
export function attachAnswers(
  contacts: Contact[],
  conversations: ContactConversationRow[],
  now: Date = new Date()
): Contact[] {
  const byKey = new Map<string, ContactConversationRow[]>();
  for (const conversation of conversations) {
    const key = `${conversation.instagramAccountId}:${conversation.commenterId}`;
    byKey.set(key, [...(byKey.get(key) ?? []), conversation]);
  }
  return contacts.map((contact) => {
    const key = `${contact.accountId}:${contact.instagramUserId}`;
    const rows = (byKey.get(key) ?? []).sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
    );
    if (rows.length === 0) return contact;
    let questionStatus: QuestionStatus | null = null;
    const answers: ContactAnswer[] = [];
    for (const row of rows) {
      const status: QuestionStatus =
        row.status === "COMPLETED"
          ? "completed"
          : row.status === "OPEN" && row.expiresAt > now
            ? "answering"
            : "closed";
      if (!questionStatus || STATUS_RANK[status] > STATUS_RANK[questionStatus]) {
        questionStatus = status;
      }
      for (const a of [...row.answers].sort((x, y) => x.questionIndex - y.questionIndex)) {
        answers.push({ campaign: row.campaignName, question: a.question, answer: a.answer });
      }
    }
    return { ...contact, answers, questionStatus };
  });
}

/**
 * Group DM log rows into one contact per person and account. Pure, so it is
 * tested without a database. `rows` may arrive in any order.
 */
export function groupContacts(
  rows: ContactLogRow[],
  clicksByRecipient: Map<string, number> = new Map(),
  hash: (id: string) => string = hashRecipientId
): Contact[] {
  const byKey = new Map<string, Contact & { lastAt: number }>();

  for (const row of rows) {
    const key = `${row.instagramAccountId}:${row.commenterId}`;
    const at = row.createdAt.getTime();
    let contact = byKey.get(key);
    if (!contact) {
      contact = {
        instagramUserId: row.commenterId,
        username: null,
        account: row.accountUsername,
        accountId: row.instagramAccountId,
        firstSeen: row.createdAt,
        lastSeen: row.createdAt,
        interactions: 0,
        messagesSent: 0,
        campaigns: [],
        keywords: [],
        lastMessage: "",
        linkClicks: 0,
        answers: [],
        questionStatus: null,
        lastAt: -Infinity,
      };
      byKey.set(key, contact);
    }

    contact.interactions += 1;
    if (row.status === "SENT") contact.messagesSent += 1;
    if (row.createdAt < contact.firstSeen) contact.firstSeen = row.createdAt;
    if (row.createdAt > contact.lastSeen) contact.lastSeen = row.createdAt;
    if (!contact.campaigns.includes(row.campaignName)) {
      contact.campaigns.push(row.campaignName);
    }
    if (row.matchedKeyword && !contact.keywords.includes(row.matchedKeyword)) {
      contact.keywords.push(row.matchedKeyword);
    }
    // The newest row decides the username and the last thing they wrote, so a
    // renamed account shows its current handle.
    if (at >= contact.lastAt) {
      contact.lastAt = at;
      contact.lastMessage = row.commentText;
      if (row.commenterName) contact.username = row.commenterName;
    } else if (!contact.username && row.commenterName) {
      contact.username = row.commenterName;
    }
  }

  return [...byKey.values()]
    .map((entry): Contact => {
      const contact: Contact & { lastAt?: number } = { ...entry };
      delete contact.lastAt;
      contact.linkClicks = clicksByRecipient.get(hash(contact.instagramUserId)) ?? 0;
      return contact;
    })
    .sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime());
}

/** Case-insensitive match on username, campaign, keyword, last message or answer. */
export function filterContacts(contacts: Contact[], search: string): Contact[] {
  const needle = search.trim().toLowerCase().replace(/^@/, "");
  if (!needle) return contacts;
  return contacts.filter((c) =>
    [
      c.username ?? "",
      c.lastMessage,
      ...c.campaigns,
      ...c.keywords,
      ...c.answers.map((x) => x.answer),
    ].some((v) =>
      v.toLowerCase().includes(needle)
    )
  );
}

export async function loadContacts({
  workspaceId,
  instagramAccountId,
}: {
  workspaceId: string;
  instagramAccountId?: string | null;
}): Promise<Contact[]> {
  const accountFilter =
    instagramAccountId && instagramAccountId !== "all"
      ? { instagramAccountId }
      : {};

  const logs = await prisma.dmLog.findMany({
    where: {
      workspaceId,
      ...accountFilter,
      automation: { saveContacts: true },
    },
    orderBy: { createdAt: "desc" },
    take: MAX_LOG_ROWS,
    select: {
      commenterId: true,
      commenterName: true,
      commentText: true,
      matchedKeyword: true,
      status: true,
      createdAt: true,
      instagramAccountId: true,
      instagramAccount: { select: { username: true } },
      automation: { select: { name: true } },
    },
  });

  // Clicks carry a hash of the recipient, never the id itself. Count them per
  // hash for the same campaigns, then match each contact by its own hash.
  const clicks = await prisma.linkClick.groupBy({
    by: ["recipientHash"],
    where: {
      workspaceId,
      ...accountFilter,
      recipientHash: { not: null },
      automation: { saveContacts: true },
    },
    _count: { _all: true },
  });
  const clicksByRecipient = new Map<string, number>();
  for (const c of clicks) {
    if (c.recipientHash) clicksByRecipient.set(c.recipientHash, c._count._all);
  }

  const contacts = groupContacts(
    logs.map((log) => ({
      commenterId: log.commenterId,
      commenterName: log.commenterName,
      commentText: log.commentText,
      matchedKeyword: log.matchedKeyword,
      status: log.status,
      createdAt: log.createdAt,
      instagramAccountId: log.instagramAccountId,
      accountUsername: log.instagramAccount.username,
      campaignName: log.automation.name,
    })),
    clicksByRecipient
  );

  // MEJORA (MEJORAS.md): answers to campaign questions.
  const conversations = await prisma.questionConversation.findMany({
    where: {
      workspaceId,
      ...accountFilter,
      automation: { saveContacts: true },
    },
    select: {
      instagramAccountId: true,
      commenterId: true,
      status: true,
      expiresAt: true,
      createdAt: true,
      automation: { select: { name: true } },
      answers: { select: { questionIndex: true, question: true, answer: true } },
    },
  });
  return attachAnswers(
    contacts,
    conversations.map((c) => ({ ...c, campaignName: c.automation.name }))
  );
}
