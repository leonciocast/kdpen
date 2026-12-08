import { NextResponse } from "next/server";
import { requirePaid } from "@/lib/auth/server";
import {
  MAX_BOOK_PAYLOAD_BYTES,
  accountFingerprint,
  isValidBookId,
  serverBookVault,
} from "@/lib/books/serverVault";
import type { SavedBookProject } from "@/lib/books/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/books/[id]
 * Fetches the full SavedBookProject (interior grids + KDP CoverDocument) for one book on this account.
 */
export async function GET(request: Request, context: RouteContext) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;

  const { id } = await context.params;
  if (!isValidBookId(id)) {
    return NextResponse.json({ error: "Invalid book id." }, { status: 400, headers: NO_STORE });
  }

  const book = serverBookVault().getBook(gate.user.sub, id);
  if (!book) {
    return NextResponse.json({ error: "Book not found." }, { status: 404, headers: NO_STORE });
  }

  return NextResponse.json(
    { accountKey: accountFingerprint(gate.user.sub), book },
    { headers: NO_STORE },
  );
}

/**
 * PUT /api/books/[id]
 * Atomically saves/updates a single SavedBookProject on the signed-in member's account.
 */
export async function PUT(request: Request, context: RouteContext) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;

  const { id } = await context.params;
  if (!isValidBookId(id)) {
    return NextResponse.json({ error: "Invalid book id." }, { status: 400, headers: NO_STORE });
  }

  let rawText = "";
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json({ error: "Could not read request body." }, { status: 400, headers: NO_STORE });
  }
  if (Buffer.byteLength(rawText, "utf8") > MAX_BOOK_PAYLOAD_BYTES + 4096) {
    return NextResponse.json({ error: "Book project exceeds 15 MB cloud limit." }, { status: 413, headers: NO_STORE });
  }

  let body: { book?: SavedBookProject; force?: boolean } | SavedBookProject;
  try {
    body = JSON.parse(rawText) as { book?: SavedBookProject; force?: boolean } | SavedBookProject;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400, headers: NO_STORE });
  }

  const book: SavedBookProject | undefined =
    "frontMatter" in body ? body : body.book;
  const force = "force" in body && typeof body.force === "boolean" ? body.force : false;

  if (!book || book.id !== id) {
    return NextResponse.json({ error: "Book id mismatch." }, { status: 400, headers: NO_STORE });
  }

  try {
    const res = serverBookVault().upsertBook(gate.user.sub, book, { force });
    if (res.status === "limit-exceeded") {
      return NextResponse.json(
        { error: "Account book limit reached (300 saved books)." },
        { status: 409, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      {
        accountKey: accountFingerprint(gate.user.sub),
        status: res.status,
        summary: res.summary,
        book: res.status === "skipped-stale" ? res.book : undefined,
      },
      { headers: NO_STORE },
    );
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message || "Could not save book." },
      { status: 400, headers: NO_STORE },
    );
  }
}

/**
 * DELETE /api/books/[id]
 * Deletes a book from the member's cloud vault and records a deletion tombstone for other devices.
 */
export async function DELETE(request: Request, context: RouteContext) {
  const gate = await requirePaid(request);
  if (gate.denied) return gate.denied;

  const { id } = await context.params;
  if (!isValidBookId(id)) {
    return NextResponse.json({ error: "Invalid book id." }, { status: 400, headers: NO_STORE });
  }

  const out = serverBookVault().deleteBook(gate.user.sub, id);
  return NextResponse.json(
    {
      accountKey: accountFingerprint(gate.user.sub),
      ok: true,
      deleted: out.deleted,
      deletedAt: out.deletedAt,
    },
    { headers: NO_STORE },
  );
}
