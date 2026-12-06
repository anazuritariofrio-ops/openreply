"use client";

/**
 * Contacts Page — MEJORA (MEJORAS.md)
 *
 * One row per person who commented a keyword or DMed a campaign, with a
 * search box and an Excel download of the same list.
 */

import { useI18n } from "@/lib/i18n/provider";
import { useCallback, useEffect, useState } from "react";
import AccountSelect, { type AccountOption } from "@/components/account-select";

interface Contact {
  instagramUserId: string;
  username: string | null;
  account: string;
  firstSeen: string;
  lastSeen: string;
  interactions: number;
  messagesSent: number;
  campaigns: string[];
  keywords: string[];
  lastMessage: string;
  linkClicks: number;
  answers: { campaign: string; question: string; answer: string }[];
  questionStatus: "answering" | "completed" | "closed" | null;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const TH =
  "px-4 py-4 text-xs font-semibold text-muted uppercase tracking-wider sm:px-6";
const TD = "px-4 py-4 sm:px-6";

export default function ContactsPage() {
  const { t, locale } = useI18n();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState(true);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState("all");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filterParams = useCallback(() => {
    const params = new URLSearchParams();
    if (selectedAccountId !== "all") {
      params.set("instagramAccountId", selectedAccountId);
    }
    if (search) params.set("search", search);
    return params;
  }, [selectedAccountId, search]);

  const fetchContacts = useCallback(async () => {
    try {
      const params = filterParams();
      params.set("page", String(page));
      params.set("limit", "25");
      const res = await fetch(`/api/contacts?${params}`);
      const data = await res.json();
      if (data.success) {
        setContacts(data.data.contacts);
        setPagination(data.data.pagination);
      }
    } catch (err) {
      console.error("Failed to fetch contacts:", err);
    } finally {
      setLoading(false);
    }
  }, [filterParams, page]);

  useEffect(() => {
    fetch("/api/dashboard/stats")
      .then((res) => res.json())
      .then((payload) => {
        if (payload.success) setAccounts(payload.data.instagramAccounts ?? []);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void fetchContacts();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [fetchContacts]);

  // Search after the person stops typing, not on every key.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      if (next !== search) {
        setLoading(true);
        setSearch(next);
        setPage(1);
      }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput, search]);

  function handleAccountChange(accountId: string) {
    setLoading(true);
    setSelectedAccountId(accountId);
    setPage(1);
  }

  const formatDate = (value: string) =>
    new Date(value).toLocaleString(locale, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });

  const exportHref = `/api/contacts/export?${filterParams()}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t("Search by username, campaign, keyword or message")}
            className="w-full max-w-md rounded-lg border border-border bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted focus:border-accent focus:outline-none"
          />
          {accounts.length > 1 && (
            <AccountSelect
              accounts={accounts}
              value={selectedAccountId}
              onChange={handleAccountChange}
            />
          )}
        </div>
        <a
          href={exportHref}
          download
          className="inline-flex items-center justify-center gap-2 rounded bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
        >
          {t("Download Excel")}
        </a>
      </div>

      <p className="text-xs text-muted">
        {t("Everyone who commented a keyword or DMed one of your campaigns. Turn off \"save these people in Contacts\" in a campaign to leave it out.")}
      </p>

      <div className="panel rounded overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className={TH}>{t("Username")}</th>
                <th className={TH}>{t("Campaigns")}</th>
                <th className={TH}>{t("Last message")}</th>
                <th className={TH}>{t("Answers")}</th>
                <th className={TH}>{t("Interactions")}</th>
                <th className={TH}>{t("DMs sent")}</th>
                <th className={TH}>{t("Link clicks")}</th>
                <th className={TH}>{t("First interaction")}</th>
                <th className={TH}>{t("Last interaction")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading &&
                [...Array(5)].map((_, i) => (
                  <tr key={i}>
                    <td colSpan={9} className={TD}>
                      <div className="h-4 bg-surface-hover rounded" />
                    </td>
                  </tr>
                ))}
              {!loading && contacts.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-muted sm:px-6">
                    {search ? t("No contacts match your search") : t("No contacts yet")}
                  </td>
                </tr>
              )}
              {!loading &&
                contacts.map((c) => (
                  <tr
                    key={`${c.account}:${c.instagramUserId}`}
                    className="hover:bg-surface-hover/50 transition-colors"
                  >
                    <td className={TD}>
                      {c.username ? (
                        <a
                          href={`https://www.instagram.com/${c.username}/`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-foreground hover:text-accent"
                        >
                          @{c.username}
                        </a>
                      ) : (
                        <span className="font-medium text-muted">
                          {c.instagramUserId.slice(0, 8)}…
                        </span>
                      )}
                      {accounts.length > 1 && (
                        <span className="block text-xs text-muted">
                          @{c.account}
                        </span>
                      )}
                    </td>
                    <td className={TD}>
                      <span className="text-muted">{c.campaigns.join(", ")}</span>
                      {c.keywords.length > 0 && (
                        <span className="mt-1 block text-xs text-muted">
                          {c.keywords.join(", ")}
                        </span>
                      )}
                    </td>
                    <td className={`${TD} max-w-[240px]`}>
                      <span className="text-muted truncate block">{c.lastMessage}</span>
                    </td>
                    <td className={`${TD} max-w-[320px] align-top`}>
                      {c.answers.map((a, i) => (
                        <span key={i} className="block text-xs text-muted">
                          <span className="text-foreground">{a.question}</span>{" "}
                          {a.answer}
                        </span>
                      ))}
                      {c.questionStatus && (
                        <span className="mt-1 block text-xs text-muted italic">
                          {c.questionStatus === "answering"
                            ? t("Answering")
                            : c.questionStatus === "completed"
                              ? t("Completed")
                              : t("Closed after 24h")}
                        </span>
                      )}
                    </td>
                    <td className={`${TD} text-muted`}>{c.interactions}</td>
                    <td className={`${TD} text-muted`}>{c.messagesSent}</td>
                    <td className={`${TD} text-muted`}>{c.linkClicks}</td>
                    <td className={`${TD} text-muted whitespace-nowrap`}>
                      {formatDate(c.firstSeen)}
                    </td>
                    <td className={`${TD} text-muted whitespace-nowrap`}>
                      {formatDate(c.lastSeen)}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>

        {pagination && pagination.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 border-t border-border sm:px-6">
            <p className="text-xs text-muted">
              {t("Showing {start}–{end} of {total}", {
                start: (pagination.page - 1) * pagination.limit + 1,
                end: Math.min(pagination.page * pagination.limit, pagination.total),
                total: pagination.total,
              })}
            </p>
            <div className="flex items-center gap-2">
              <button
                disabled={page <= 1}
                onClick={() => {
                  setLoading(true);
                  setPage(page - 1);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-muted border border-border hover:text-foreground hover:border-border-hover transition-all disabled:opacity-30 disabled:pointer-events-none"
              >
                {t("Previous")}
              </button>
              <span className="text-xs text-muted px-2">
                {page} / {pagination.totalPages}
              </span>
              <button
                disabled={page >= pagination.totalPages}
                onClick={() => {
                  setLoading(true);
                  setPage(page + 1);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-muted border border-border hover:text-foreground hover:border-border-hover transition-all disabled:opacity-30 disabled:pointer-events-none"
              >
                {t("Next")}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
