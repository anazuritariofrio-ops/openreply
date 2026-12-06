// MEJORA (MEJORAS.md): Contacts list for the dashboard.

import { NextRequest, NextResponse } from "next/server";
import { getCurrentWorkspaceId } from "@/lib/auth";
import { filterContacts, loadContacts } from "@/lib/contacts/contacts";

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
  const page = Math.max(1, Number.parseInt(params.get("page") ?? "1", 10) || 1);
  const limit = Math.min(
    100,
    Math.max(1, Number.parseInt(params.get("limit") ?? "25", 10) || 25)
  );

  const contacts = filterContacts(
    await loadContacts({
      workspaceId,
      instagramAccountId: params.get("instagramAccountId"),
    }),
    params.get("search") ?? ""
  );

  const total = contacts.length;
  return NextResponse.json({
    success: true,
    data: {
      contacts: contacts.slice((page - 1) * limit, page * limit),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
}
