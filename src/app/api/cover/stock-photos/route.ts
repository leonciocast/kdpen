import { NextResponse } from "next/server";
import { BUNDLED_HD_COVER_PHOTOS, instantBundledPhotosForQuery } from "@/lib/cover/studioImages";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface StockPhotoHit {
  id: string;
  title: string;
  width: number;
  height: number;
  thumbUrl: string;
  proxyUrl: string;
  license: "cc0" | "pdm";
  bundled?: boolean;
}

interface WikimediaPage {
  pageid?: number;
  title?: string;
  imageinfo?: Array<{
    url?: string;
    thumburl?: string;
    thumbwidth?: number;
    thumbheight?: number;
    width?: number;
    height?: number;
    mime?: string;
    extmetadata?: {
      LicenseShortName?: { value?: string };
      License?: { value?: string };
      ObjectName?: { value?: string };
    };
  }>;
}

interface OpenverseResult {
  id?: string;
  title?: string;
  url?: string;
  thumbnail?: string;
  width?: number;
  height?: number;
  license?: string;
}

const SEARCH_CACHE_TTL_MS = 45 * 60 * 1000;
const MAX_SEARCH_CACHE_KEYS = 160;
const searchMemoryCache = new Map<string, { ts: number; results: StockPhotoHit[]; source: string }>();
const inFlightSearches = new Map<string, Promise<StockPhotoHit[]>>();

const EXCLUDED_ARTIFACT_RE =
  /\bMET\s+[A-Z]{0,4}\d+|diagram|chart|poster|map of|logo|icon|carpet|tapestry|cabinet|pottery|ceramic|fragment|manuscript|coin|herbarium|specimen|coat of arms|document|page \d/i;

function parsePublicDomainLicense(extmeta?: {
  LicenseShortName?: { value?: string };
  License?: { value?: string };
}): "cc0" | "pdm" | null {
  if (!extmeta) return null;
  const combined = `${extmeta.LicenseShortName?.value || ""} ${extmeta.License?.value || ""}`.toLowerCase();
  if (combined.includes("cc0") || combined.includes("cc-zero") || combined.includes("zero")) return "cc0";
  if (
    combined.includes("public domain") ||
    combined.includes("pd-") ||
    /\bpd\b/.test(combined) ||
    combined.includes("unsplash") ||
    combined.includes("pixabay") ||
    combined.includes("pexels")
  ) {
    return "pdm";
  }
  return null;
}

function toFastWikimediaThumb(highResUrl: string): string {
  // Wikimedia thumb URLs end with `/<width>px-<filename>`; requesting 360px cuts gallery thumbnails from ~450KB to ~18KB.
  if (highResUrl.includes("upload.wikimedia.org/") && /\/\d+px-[^/]+$/.test(highResUrl)) {
    return highResUrl.replace(/\/\d+px-([^/]+)$/, "/360px-$1");
  }
  return highResUrl;
}

async function queryWikimediaSearch(gsr: string, limit = 24, timeoutMs = 2700): Promise<StockPhotoHit[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const url =
      `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6` +
      `&gsrsearch=${encodeURIComponent(gsr)}&gsrlimit=${limit}&prop=imageinfo` +
      `&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&format=json`;
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "BooktolCoverStudio/1.0 (CC0 Commercial Cover Search)",
        Accept: "application/json",
      },
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { query?: { pages?: Record<string, WikimediaPage> } };
    const pages = Object.values(data.query?.pages || {});
    const hits: StockPhotoHit[] = [];

    for (const p of pages) {
      const ii = p.imageinfo?.[0];
      if (!ii) continue;
      const lic = parsePublicDomainLicense(ii.extmetadata);
      if (!lic) continue;
      const mime = (ii.mime || "").toLowerCase();
      if (!mime.includes("jpeg") && !mime.includes("png") && !mime.includes("webp")) continue;
      const w = Number(ii.width) || 0;
      const h = Number(ii.height) || 0;
      if (w < 640 || h < 480) continue;
      const highRes = ii.thumburl || ii.url || "";
      if (!highRes.startsWith("https://")) continue;
      const cleanTitle = (p.title || "")
        .replace(/^File:/i, "")
        .replace(/\.[a-z0-9]+$/i, "")
        .replace(/[_-]+/g, " ")
        .trim()
        .slice(0, 72);
      if (EXCLUDED_ARTIFACT_RE.test(cleanTitle)) continue;
      const fastThumb = toFastWikimediaThumb(highRes);
      hits.push({
        id: `wm-${p.pageid || cleanTitle}`,
        title: cleanTitle || "HD Cover Photo",
        width: Number(ii.thumbwidth) || w,
        height: Number(ii.thumbheight) || h,
        thumbUrl: `/api/cover/stock-image?url=${encodeURIComponent(fastThumb)}`,
        proxyUrl: `/api/cover/stock-image?url=${encodeURIComponent(highRes)}`,
        license: lic,
      });
    }
    return hits;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchOpenverseCc0(query: string, timeoutMs = 2100): Promise<StockPhotoHit[]> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const apiUrl = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&license=cc0,pdm&category=photograph&extension=jpg,jpeg,png&page_size=14`;
    const res = await fetch(apiUrl, {
      signal: ctrl.signal,
      headers: {
        "User-Agent": "BooktolCoverStudio/1.0 (CC0 Commercial Cover Search)",
        Accept: "application/json",
      },
    });
    if (!res.ok) return [];
    const payload = (await res.json()) as { results?: OpenverseResult[] };
    const hits: StockPhotoHit[] = [];
    for (const item of payload.results || []) {
      const lic = (item.license || "").toLowerCase();
      if (lic !== "cc0" && lic !== "pdm") continue;
      const fullUrl = typeof item.url === "string" ? item.url : "";
      if (!fullUrl.startsWith("https://") || fullUrl.includes("metmuseum.org")) continue;
      const w = Number(item.width) || 0;
      const h = Number(item.height) || 0;
      if (w < 640 || h < 480) continue;
      const cleanTitle = String(item.title || query).trim().slice(0, 72);
      if (EXCLUDED_ARTIFACT_RE.test(cleanTitle)) continue;
      const thumbRaw =
        typeof item.thumbnail === "string" &&
        item.thumbnail.startsWith("https://") &&
        !item.thumbnail.includes("metmuseum.org")
          ? item.thumbnail
          : fullUrl;
      hits.push({
        id: `ov-${String(item.id || fullUrl).slice(0, 48)}`,
        title: cleanTitle || "HD Cover Photo",
        width: w,
        height: h,
        thumbUrl: `/api/cover/stock-image?url=${encodeURIComponent(thumbRaw)}`,
        proxyUrl: `/api/cover/stock-image?url=${encodeURIComponent(fullUrl)}`,
        license: lic,
      });
    }
    return hits;
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function searchCommercialFreePhotos(rawQuery: string): Promise<StockPhotoHit[]> {
  const tokens = rawQuery
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);
  const cleanQ = tokens.join(" ") || rawQuery;

  // Single-pass parallel search (no sequential 2-stage waterfall!):
  // For multi-word category chips (e.g. "kitten puppy bird butterfly"), run both the focused query AND
  // the OR-broadened CC-Zero query concurrently in a single ~1.5-2.5s window.
  const tasks: Promise<StockPhotoHit[]>[] =
    tokens.length >= 3
      ? [
          queryWikimediaSearch(`(${tokens.slice(0, 4).join(" OR ")}) incategory:"CC-Zero" filetype:bitmap`, 26, 2600),
          queryWikimediaSearch(`${tokens.slice(0, 2).join(" ")} incategory:"CC-Zero" filetype:bitmap`, 14, 2400),
          searchOpenverseCc0(tokens.slice(0, 2).join(" "), 2000),
        ]
      : tokens.length === 2
        ? [
            queryWikimediaSearch(`${cleanQ} incategory:"CC-Zero" filetype:bitmap`, 20, 2500),
            queryWikimediaSearch(`(${tokens[0]} OR ${tokens[1]}) incategory:"CC-Zero" filetype:bitmap`, 20, 2500),
            searchOpenverseCc0(cleanQ, 2000),
          ]
        : [
            queryWikimediaSearch(`${cleanQ} incategory:"CC-Zero" filetype:bitmap`, 26, 2600),
            searchOpenverseCc0(cleanQ, 2000),
          ];

  const batches = await Promise.all(tasks);
  const seenIds = new Set<string>();
  const combined: StockPhotoHit[] = [];
  for (const list of batches) {
    for (const h of list) {
      if (!seenIds.has(h.id)) {
        seenIds.add(h.id);
        combined.push(h);
      }
    }
  }
  return combined.slice(0, 24);
}

function getCachedOrFetchLive(cleanKey: string, rawQ: string): Promise<StockPhotoHit[]> {
  const existing = inFlightSearches.get(cleanKey);
  if (existing) return existing;
  const promise = searchCommercialFreePhotos(rawQ).finally(() => {
    inFlightSearches.delete(cleanKey);
  });
  inFlightSearches.set(cleanKey, promise);
  return promise;
}

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const rawQ = (searchParams.get("q") || "").trim().slice(0, 80);
  const cacheKey = rawQ.toLowerCase();

  if (!rawQ) {
    const allBundled: StockPhotoHit[] = BUNDLED_HD_COVER_PHOTOS.map((p) => ({
      id: `bundled-${p.id}`,
      title: p.label,
      width: p.width,
      height: p.height,
      thumbUrl: p.src,
      proxyUrl: p.src,
      license: "cc0",
      bundled: true,
    }));
    return NextResponse.json(
      { results: allBundled, total: allBundled.length, source: "bundled-cc0" },
      { headers: { "Cache-Control": "public, max-age=1800" } },
    );
  }

  const cached = searchMemoryCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < SEARCH_CACHE_TTL_MS) {
    return NextResponse.json(
      { results: cached.results, total: cached.results.length, source: `${cached.source}-cached` },
      { headers: { "Cache-Control": "public, max-age=1800" } },
    );
  }

  const bundledMatches: StockPhotoHit[] = instantBundledPhotosForQuery(rawQ);
  const liveHits = await getCachedOrFetchLive(cacheKey, rawQ);
  const merged = [...bundledMatches.slice(0, 6), ...liveHits];
  const source = liveHits.length > 0 ? "live-cc0" : "bundled-fallback";

  if (merged.length > 0) {
    if (searchMemoryCache.size >= MAX_SEARCH_CACHE_KEYS) {
      const oldestKey = searchMemoryCache.keys().next().value;
      if (oldestKey !== undefined) searchMemoryCache.delete(oldestKey);
    }
    searchMemoryCache.set(cacheKey, { ts: Date.now(), results: merged, source });
  }

  return NextResponse.json(
    {
      results: merged,
      total: merged.length,
      source,
    },
    { headers: { "Cache-Control": "public, max-age=1800" } },
  );
}
