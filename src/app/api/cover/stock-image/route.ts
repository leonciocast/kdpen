import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_BYTES = 14 * 1024 * 1024;
const MAX_CACHE_ENTRIES = 120;
const MAX_CACHE_TOTAL_BYTES = 64 * 1024 * 1024;
const IMAGE_CACHE_TTL_MS = 60 * 60 * 1000;

interface CachedBinaryImage {
  buf: ArrayBuffer;
  ct: string;
  ts: number;
}

const binaryImageCache = new Map<string, CachedBinaryImage>();
let cachedTotalBytes = 0;
const inFlightImages = new Map<string, Promise<CachedBinaryImage | { error: string; status: number }>>();

function storeCachedImage(key: string, entry: CachedBinaryImage): void {
  if (entry.buf.byteLength > 4 * 1024 * 1024) return;
  const prev = binaryImageCache.get(key);
  if (prev) {
    cachedTotalBytes -= prev.buf.byteLength;
    binaryImageCache.delete(key);
  }
  while (
    binaryImageCache.size >= MAX_CACHE_ENTRIES ||
    cachedTotalBytes + entry.buf.byteLength > MAX_CACHE_TOTAL_BYTES
  ) {
    const oldest = binaryImageCache.entries().next().value;
    if (!oldest) break;
    cachedTotalBytes -= oldest[1].buf.byteLength;
    binaryImageCache.delete(oldest[0]);
  }
  binaryImageCache.set(key, entry);
  cachedTotalBytes += entry.buf.byteLength;
}

function isSafePublicHttpsUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host === "::1" ||
      host === "[::1]" ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^0\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Same-origin CORS-safe HTTPS image proxy for CC0 / Public-Domain stock photos
 * so HTML5 `<canvas>` 300-DPI cover rendering and PDF/PNG export never taint.
 */
export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const target = isSafePublicHttpsUrl(searchParams.get("url") || "");
  if (!target) {
    return NextResponse.json({ error: "Invalid image URL" }, { status: 400 });
  }
  const cacheKey = target.toString();

  const cached = binaryImageCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < IMAGE_CACHE_TTL_MS) {
    return new Response(cached.buf, {
      status: 200,
      headers: {
        "Content-Type": cached.ct,
        "Cache-Control": "public, max-age=86400, immutable",
      },
    });
  }

  let job = inFlightImages.get(cacheKey);
  if (!job) {
    job = (async (): Promise<CachedBinaryImage | { error: string; status: number }> => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 6500);
      try {
        const upstream = await fetch(cacheKey, {
          signal: ctrl.signal,
          redirect: "follow",
          headers: {
            "User-Agent": "BooktolCoverStudio/1.0 (CC0 Cover Image Proxy)",
            Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
          },
        });
        if (!upstream.ok) {
          return { error: "Upstream image unavailable", status: 502 };
        }
        const finalUrl = isSafePublicHttpsUrl(upstream.url || cacheKey);
        if (!finalUrl) {
          return { error: "Blocked redirect target", status: 400 };
        }
        const ct = (upstream.headers.get("content-type") || "").toLowerCase();
        if (!ct.startsWith("image/") || ct.includes("svg")) {
          return { error: "Unsupported content type", status: 415 };
        }
        const lenHeader = Number(upstream.headers.get("content-length") || 0);
        if (lenHeader > MAX_IMAGE_BYTES) {
          return { error: "Image too large", status: 413 };
        }
        const buf = await upstream.arrayBuffer();
        if (buf.byteLength > MAX_IMAGE_BYTES || buf.byteLength < 256) {
          return { error: "Invalid image payload", status: 413 };
        }
        const entry: CachedBinaryImage = { buf, ct, ts: Date.now() };
        storeCachedImage(cacheKey, entry);
        return entry;
      } catch {
        return { error: "Could not load stock image", status: 504 };
      } finally {
        clearTimeout(timer);
      }
    })().finally(() => {
      inFlightImages.delete(cacheKey);
    });
    inFlightImages.set(cacheKey, job);
  }

  const outcome = await job;
  if ("error" in outcome) {
    return NextResponse.json({ error: outcome.error }, { status: outcome.status });
  }
  return new Response(outcome.buf, {
    status: 200,
    headers: {
      "Content-Type": outcome.ct,
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}
