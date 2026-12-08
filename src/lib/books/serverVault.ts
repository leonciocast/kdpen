/**
 * Per-account Server Book Vault for signed-in Booktol users (server-only).
 *
 * Mirrors the zero-native-dependency durable storage model of `src/lib/ai/books/meter.ts`:
 * - Production: `/var/www/puzzles-web/shared/book-vault/<memberHash>/` (survives releases & rollbacks on Node 20.20.2).
 * - Local / Dev: `<os.tmpdir()>/booktol-book-vault-v1/<memberHash>/` (or `BOOK_VAULT_DIR` override).
 * - Atomic `tmp -> fsync -> rename` writes prevent torn JSON files.
 * - Deletion tombstones (`deleted[bookId] = isoTimestamp`) keep multi-device sync consistent.
 */
import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { toSavedBookSummary } from "./store";
import type { SavedBookProject, SavedBookSummary } from "./types";

export const MAX_BOOKS_PER_ACCOUNT = 300;
export const MAX_BOOK_PAYLOAD_BYTES = 15 * 1024 * 1024; // 15 MB per book (grids + cover artwork)
const TOMBSTONE_RETENTION_MS = 90 * 24 * 3600 * 1000;
const SAFE_BOOK_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,95}$/;

export interface AccountVaultIndex {
  version: 1;
  updatedAt: string;
  summaries: SavedBookSummary[];
  /** bookId -> ISO timestamp when deleted on this account. */
  deleted: Record<string, string>;
}

export function bookVaultDir(env: NodeJS.ProcessEnv = process.env): string {
  if (env.BOOK_VAULT_DIR?.trim()) return env.BOOK_VAULT_DIR.trim();
  if (env.NODE_ENV === "production" && fs.existsSync("/var/www/puzzles-web")) {
    return "/var/www/puzzles-web/shared/book-vault";
  }
  return path.join(os.tmpdir(), "booktol-book-vault-v1");
}

/** Hash Booktol Cognito `sub` so raw user IDs and emails never appear in disk paths. */
export function vaultMemberKey(sub: string): string {
  return createHash("sha256").update(`booktol-member:${sub}`).digest("base64url").slice(0, 32);
}

/** Non-PII account fingerprint returned to the signed-in browser to isolate local caches per user. */
export function accountFingerprint(sub: string): string {
  return `acct_${vaultMemberKey(sub).slice(0, 16)}`;
}

export function isValidBookId(id: unknown): id is string {
  return typeof id === "string" && SAFE_BOOK_ID_RE.test(id);
}

function sortSummaries(list: SavedBookSummary[]): SavedBookSummary[] {
  return [...list].sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
}

function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o750 });
  const tmpPath = `${filePath}.tmp.${process.pid}.${randomBytes(4).toString("hex")}`;
  const json = JSON.stringify(data);
  const fd = fs.openSync(tmpPath, "w", 0o640);
  try {
    fs.writeSync(fd, json);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, filePath);
}

function pruneOldTombstones(deleted: Record<string, string>, nowMs = Date.now()): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [id, iso] of Object.entries(deleted || {})) {
    if (!isValidBookId(id) || typeof iso !== "string") continue;
    const t = Date.parse(iso);
    if (Number.isFinite(t) && nowMs - t <= TOMBSTONE_RETENTION_MS) {
      out[id] = iso;
    }
  }
  return out;
}

export class ServerBookVault {
  constructor(readonly rootDir: string = bookVaultDir()) {}

  private memberDir(sub: string): string {
    return path.join(this.rootDir, vaultMemberKey(sub));
  }

  private booksDir(sub: string): string {
    return path.join(this.memberDir(sub), "books");
  }

  private indexFile(sub: string): string {
    return path.join(this.memberDir(sub), "index.json");
  }

  private bookFile(sub: string, bookId: string): string {
    if (!isValidBookId(bookId)) {
      throw new Error("Invalid book project id");
    }
    return path.join(this.booksDir(sub), `${bookId}.json`);
  }

  readIndex(sub: string): AccountVaultIndex {
    const file = this.indexFile(sub);
    try {
      const raw = fs.readFileSync(file, "utf8");
      const parsed = JSON.parse(raw) as Partial<AccountVaultIndex>;
      const summaries = Array.isArray(parsed.summaries)
        ? sortSummaries(parsed.summaries.filter((s) => s && isValidBookId(s.id)))
        : [];
      const deleted = pruneOldTombstones(parsed.deleted ?? {});
      return {
        version: 1,
        updatedAt: typeof parsed.updatedAt === "string" ? parsed.updatedAt : new Date(0).toISOString(),
        summaries,
        deleted,
      };
    } catch {
      return {
        version: 1,
        updatedAt: new Date(0).toISOString(),
        summaries: [],
        deleted: {},
      };
    }
  }

  getBook(sub: string, bookId: string): SavedBookProject | null {
    if (!isValidBookId(bookId)) return null;
    try {
      const raw = fs.readFileSync(this.bookFile(sub, bookId), "utf8");
      const parsed = JSON.parse(raw) as SavedBookProject;
      return parsed && parsed.id === bookId ? parsed : null;
    } catch {
      return null;
    }
  }

  /**
   * Upsert a book into the user's cloud vault using Last-Write-Wins (`updatedAt`).
   * Returns `{ status: "saved" | "skipped-stale" | "skipped-deleted" | "limit-exceeded", summary }`.
   */
  upsertBook(
    sub: string,
    incoming: SavedBookProject,
    opts?: { force?: boolean },
  ): {
    status: "saved" | "skipped-stale" | "skipped-deleted" | "limit-exceeded";
    book: SavedBookProject | null;
    summary: SavedBookSummary | null;
  } {
    if (!incoming || !isValidBookId(incoming.id) || !incoming.frontMatter || !incoming.interior) {
      throw new Error("Invalid SavedBookProject payload");
    }

    const index = this.readIndex(sub);
    const incomingUpdated =
      typeof incoming.updatedAt === "string" && Number.isFinite(Date.parse(incoming.updatedAt))
        ? incoming.updatedAt
        : new Date().toISOString();

    if (!opts?.force) {
      const deletedAt = index.deleted[incoming.id];
      if (deletedAt && deletedAt > incomingUpdated) {
        return { status: "skipped-deleted", book: null, summary: null };
      }
      const existingSummary = index.summaries.find((s) => s.id === incoming.id);
      if (existingSummary && existingSummary.updatedAt > incomingUpdated) {
        const existingBook = this.getBook(sub, incoming.id);
        return { status: "skipped-stale", book: existingBook, summary: existingSummary };
      }
    }

    const isNew = !index.summaries.some((s) => s.id === incoming.id);
    if (isNew && index.summaries.length >= MAX_BOOKS_PER_ACCOUNT) {
      return { status: "limit-exceeded", book: null, summary: null };
    }

    const normalized: SavedBookProject = {
      ...incoming,
      version: 1,
      createdAt: incoming.createdAt || incomingUpdated,
      updatedAt: incomingUpdated,
    };

    const serialized = JSON.stringify(normalized);
    if (Buffer.byteLength(serialized, "utf8") > MAX_BOOK_PAYLOAD_BYTES) {
      throw new Error("Book project exceeds maximum cloud payload size (15 MB).");
    }

    writeJsonAtomic(this.bookFile(sub, normalized.id), normalized);

    const summary = toSavedBookSummary(normalized);
    const nextDeleted = { ...index.deleted };
    delete nextDeleted[normalized.id];
    const nextSummaries = sortSummaries([
      summary,
      ...index.summaries.filter((s) => s.id !== normalized.id),
    ]);
    const nextIndex: AccountVaultIndex = {
      version: 1,
      updatedAt: new Date().toISOString(),
      summaries: nextSummaries,
      deleted: nextDeleted,
    };
    writeJsonAtomic(this.indexFile(sub), nextIndex);

    return { status: "saved", book: normalized, summary };
  }

  deleteBook(sub: string, bookId: string): { deleted: boolean; deletedAt: string } {
    if (!isValidBookId(bookId)) {
      throw new Error("Invalid book project id");
    }
    const deletedAt = new Date().toISOString();
    try {
      fs.unlinkSync(this.bookFile(sub, bookId));
    } catch {
      /* already absent */
    }
    const index = this.readIndex(sub);
    const hadSummary = index.summaries.some((s) => s.id === bookId);
    const nextIndex: AccountVaultIndex = {
      version: 1,
      updatedAt: deletedAt,
      summaries: index.summaries.filter((s) => s.id !== bookId),
      deleted: {
        ...pruneOldTombstones(index.deleted),
        [bookId]: deletedAt,
      },
    };
    writeJsonAtomic(this.indexFile(sub), nextIndex);
    return { deleted: hadSummary, deletedAt };
  }
}

const g = globalThis as unknown as { __serverBookVault?: ServerBookVault };

export function serverBookVault(): ServerBookVault {
  return (g.__serverBookVault ??= new ServerBookVault(bookVaultDir()));
}

/** Tests only: inject an isolated vault directory. */
export function setServerBookVaultForTests(vault: ServerBookVault | undefined): void {
  g.__serverBookVault = vault;
}
