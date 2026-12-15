/**
 * User-Uploaded Custom Cover Fonts (TTF / OTF / WOFF / WOFF2).
 *
 * Persisted in browser IndexedDB (`booktol-cover-custom-fonts-v1`), registered into
 * `document.fonts` for instant 300-DPI canvas rendering, and registered in `coverFonts.ts`
 * so uploaded TTF fonts also embed cleanly into exported KDP PDFs.
 */
import {
  type CustomCoverFontKey,
  type CustomCoverFontSpec,
  listCustomCoverFontSpecs,
  registerCustomCoverFontSpec,
  unregisterCustomCoverFontSpec,
} from "./coverFonts";

export type CustomFontFormat = "ttf" | "otf" | "woff" | "woff2";

export interface StoredCustomCoverFont {
  key: CustomCoverFontKey;
  familyName: string;
  fileName: string;
  format: CustomFontFormat;
  dataBase64: string;
  addedAt: string;
}

const IDB_NAME = "booktol-cover-custom-fonts-v1";
const IDB_STORE = "fonts";
const CUSTOM_FONTS_EVENT = "booktol:custom-fonts-changed";
const MAX_FONT_FILE_BYTES = 12 * 1024 * 1024;

let hydratePromise: Promise<void> | null = null;
const registeredFaceKeys = new Set<string>();

export function parseCustomFontFormat(fileName: string): CustomFontFormat | null {
  const ext = (fileName.split(".").pop() || "").toLowerCase();
  if (ext === "ttf" || ext === "otf" || ext === "woff" || ext === "woff2") return ext;
  return null;
}

export function parseFontDisplayNameFromFile(fileName: string): string {
  const stem = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/\b(regular|variablefont|wght|opsz|roman)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  return (stem || "Custom Font").slice(0, 42);
}

function slugifyFontKey(familyName: string): CustomCoverFontKey {
  const slug = familyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return `custom:${slug || "font"}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 0x8000)));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function toCustomSpec(record: StoredCustomCoverFont): CustomCoverFontSpec {
  const pdfSafe = `${record.familyName.replace(/[^A-Za-z0-9]/g, "") || "Custom"}UserCover`;
  return {
    key: record.key,
    label: `${record.familyName} (Uploaded)`,
    familyName: record.familyName,
    pdfName: pdfSafe,
    regularFile: record.fileName,
    boldFile: record.fileName,
    css: `'${record.familyName.replace(/'/g, "")}', sans-serif`,
    category: "display",
    format: record.format,
    dataBase64: record.dataBase64,
  };
}

function openCustomFontsIdb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbReadAll(): Promise<StoredCustomCoverFont[]> {
  const db = await openCustomFontsIdb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).getAll();
      req.onsuccess = () => {
        db.close();
        resolve(Array.isArray(req.result) ? (req.result as StoredCustomCoverFont[]) : []);
      };
      req.onerror = () => {
        db.close();
        resolve([]);
      };
    } catch {
      db.close();
      resolve([]);
    }
  });
}

async function idbPut(record: StoredCustomCoverFont): Promise<void> {
  const db = await openCustomFontsIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function idbDelete(key: CustomCoverFontKey): Promise<void> {
  const db = await openCustomFontsIdb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

async function loadIntoDocumentFonts(familyName: string, buffer: ArrayBuffer): Promise<void> {
  if (typeof window === "undefined" || typeof FontFace === "undefined") return;
  const copy1 = buffer.slice(0);
  const copy2 = buffer.slice(0);
  const regular = new FontFace(familyName, copy1, { weight: "400", style: "normal" });
  const bold = new FontFace(familyName, copy2, { weight: "700", style: "normal" });
  const [loadedReg, loadedBold] = await Promise.all([regular.load(), bold.load()]);
  document.fonts.add(loadedReg);
  document.fonts.add(loadedBold);
}

function notifyCustomFontsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(CUSTOM_FONTS_EVENT));
  }
}

export function subscribeCustomCoverFonts(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CUSTOM_FONTS_EVENT, onChange);
  return () => window.removeEventListener(CUSTOM_FONTS_EVENT, onChange);
}

/** Hydrate all saved user-uploaded fonts from IndexedDB into `coverFonts` & `document.fonts`. */
export function ensureCustomCoverFontsLoaded(): Promise<CustomCoverFontSpec[]> {
  if (typeof window === "undefined") return Promise.resolve(listCustomCoverFontSpecs());
  if (!hydratePromise) {
    hydratePromise = (async () => {
      const records = await idbReadAll();
      for (const rec of records) {
        const spec = toCustomSpec(rec);
        registerCustomCoverFontSpec(spec);
        if (!registeredFaceKeys.has(rec.key)) {
          try {
            const bytes = base64ToBytes(rec.dataBase64);
            const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
            await loadIntoDocumentFonts(rec.familyName, buf);
            registeredFaceKeys.add(rec.key);
          } catch {
            /* ignore corrupted font entry */
          }
        }
      }
      if (records.length > 0) notifyCustomFontsChanged();
    })();
  }
  return hydratePromise.then(() => listCustomCoverFontSpecs());
}

/** Upload a user's TTF / OTF / WOFF / WOFF2 font file, load it immediately, and save to IndexedDB. */
export async function uploadCustomCoverFont(file: File): Promise<CustomCoverFontSpec> {
  const format = parseCustomFontFormat(file.name);
  if (!format) {
    throw new Error("Please upload a .ttf, .otf, .woff, or .woff2 font file.");
  }
  if (file.size <= 0 || file.size > MAX_FONT_FILE_BYTES) {
    throw new Error("Font file must be under 12 MB.");
  }
  const buffer = await file.arrayBuffer();
  const familyName = parseFontDisplayNameFromFile(file.name);
  const key = slugifyFontKey(familyName);

  await loadIntoDocumentFonts(familyName, buffer);
  registeredFaceKeys.add(key);

  const record: StoredCustomCoverFont = {
    key,
    familyName,
    fileName: file.name,
    format,
    dataBase64: bytesToBase64(new Uint8Array(buffer)),
    addedAt: new Date().toISOString(),
  };
  const spec = toCustomSpec(record);
  registerCustomCoverFontSpec(spec);
  await idbPut(record);
  notifyCustomFontsChanged();
  return spec;
}

/** Register an in-memory custom font directly (used in tests or programmatic imports). */
export function registerInMemoryCustomFont(record: StoredCustomCoverFont): CustomCoverFontSpec {
  const spec = toCustomSpec(record);
  registerCustomCoverFontSpec(spec);
  notifyCustomFontsChanged();
  return spec;
}

export async function deleteCustomCoverFont(key: CustomCoverFontKey): Promise<void> {
  unregisterCustomCoverFontSpec(key);
  registeredFaceKeys.delete(key);
  await idbDelete(key);
  notifyCustomFontsChanged();
}
