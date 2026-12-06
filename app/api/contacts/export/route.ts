// MEJORA (MEJORAS.md): download every contact as an Excel (.xlsx) file.

import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { filterContacts, loadContacts } from "@/lib/contacts/contacts";
import { buildContactsWorkbook } from "@/lib/contacts/excel";
import { getI18n } from "@/lib/i18n/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const workspaceId = await getCurrentWorkspaceId();
  if (!workspaceId) {
    return NextResponse.json(
      { success: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  const params = request.nextUrl.searchParams;
  const contacts = filterContacts(
    await loadContacts({
      workspaceId,
      instagramAccountId: params.get("instagramAccountId"),
    }),
    params.get("search") ?? ""
  );

  const { t } = await getI18n();
  const file = await buildContactsWorkbook(contacts, {
    username: t("Username"),
    profile: t("Profile"),
    account: t("Account"),
    firstSeen: t("First interaction"),
    lastSeen: t("Last interaction"),
    interactions: t("Interactions"),
    messagesSent: t("DMs sent"),
    linkClicks: t("Link clicks"),
    campaigns: t("Campaigns"),
    keywords: t("Keywords"),
    lastMessage: t("Last message"),
    instagramUserId: t("Instagram user ID"),
    // MEJORA 2 (MEJORAS.md)
    questionStatus: t("Questions"),
    statusAnswering: t("Answering"),
    statusCompleted: t("Completed"),
    statusClosed: t("Closed after 24h"),
  });

  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="contactos-${date}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
