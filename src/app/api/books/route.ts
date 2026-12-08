import { NextResponse } from "next/server";
import { requirePaid } from "@/lib/auth/server";
import {
  MAX_BOOK_PAYLOAD_BYTES,
  accountFingerprint,
  isValidBookId,
  serverBookVault,
} from "@/lib/books/serverVault";
import type { SavedBookProject, SavedBookSummary } from "@/lib/books/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * GET /api/books
 * Lists all saved book summaries + deletion tombstones for the signed-in Booktol member.
 */
export async function GET(request: Request) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;

  const vault = serverBookVault();
  const index = vault.readIndex(gate.user.sub);
  return NextResponse.json(
    {
      accountKey: accountFingerprint(gate.user.sub),
      email: gate.user.email || "",
      updatedAt: index.updatedAt,
      summaries: index.summaries,
      deleted: index.deleted,
    },
    { headers: NO_STORE },
  );
}

/**
 * POST /api/books
 * Upserts a single `{ book }` or batch `{ books: SavedBookProject[] }` into the signed-in member's cloud vault.
 */
export async function POST(request: Request) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;

  let rawText = "";
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json({ error: "Could not read request body." }, { status: 400, headers: NO_STORE });
  }
  if (Buffer.byteLength(rawText, "utf8") > MAX_BOOK_PAYLOAD_BYTES * 3) {
    return NextResponse.json({ error: "Payload too large." }, { status: 413, headers: NO_STORE });
  }

  let parsed: { book?: SavedBookProject; books?: SavedBookProject[]; force?: boolean };
  try {
    parsed = JSON.parse(rawText) as { book?: SavedBookProject; books?: SavedBookProject[]; force?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers: NO_STORE });
  }

  const incomingList: SavedBookProject[] = Array.isArray(parsed.books)
    ? parsed.books
    : parsed.book
      ? [parsed.book]
      : [];

  if (incomingList.length === 0 || incomingList.length > 50) {
    return NextResponse.json(
      { error: "Provide between 1 and 50 books per sync request." },
      { status: 400, headers: NO_STORE },
    );
  }

  const vault = serverBookVault();
  const results: { id: string; status: string; summary: SavedBookSummary | null }[] = [];

  for (const item of incomingList) {
    if (!item || !isValidBookId(item.id)) {
      return NextResponse.json({ error: "Invalid book id." }, { status: 400, headers: NO_STORE });
    }
    try {
      const res = vault.upsertBook(gate.user.sub, item, { force: Boolean(parsed.force) });
      results.push({ id: item.id, status: res.status, summary: res.summary });
    } catch (err) {
      return NextResponse.json(
        { error: (err as Error).message || "Could not save book project." },
        { status: 400, headers: NO_STORE },
      );
    }
  }

  const latestIndex = vault.readIndex(gate.user.sub);
  return NextResponse.json(
    {
      accountKey: accountFingerprint(gate.user.sub),
      results,
      summaries: latestIndex.summaries,
      deleted: latestIndex.deleted,
    },
    { headers: NO_STORE },
  );
}
