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
  firstSeen: Date;
  lastSeen: Date;
  interactions: number;
  messagesSent: number;
  campaigns: string[];
  keywords: string[];
  lastMessage: string;
  linkClicks: number;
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
        firstSeen: row.createdAt,
        lastSeen: row.createdAt,
        interactions: 0,
        messagesSent: 0,
        campaigns: [],
        keywords: [],
        lastMessage: "",
        linkClicks: 0,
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

/** Case-insensitive match on username, campaign, keyword or last message. */
export function filterContacts(contacts: Contact[], search: string): Contact[] {
  const needle = search.trim().toLowerCase().replace(/^@/, "");
  if (!needle) return contacts;
  return contacts.filter((c) =>
    [c.username ?? "", c.lastMessage, ...c.campaigns, ...c.keywords].some((v) =>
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

  return groupContacts(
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
}
