/** Node-only helper (scripts and tests): read every bundled font as base64. */
import { existsSync, readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import { COVER_FONT_ORDER, filesForCoverFonts } from "../cover/coverFonts";
import { FONT_FAMILIES } from "../design/fonts";
import type { FontData } from "./fonts";

export function nodeFonts(root = process.cwd()): FontData {
  let dir = join(root, "public", "fonts");
  if (!existsSync(dir)) {
    dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "public", "fonts");
  }
  const out: FontData = {};
  const files = new Set<string>(filesForCoverFonts(COVER_FONT_ORDER));
  for (const f of Object.values(FONT_FAMILIES)) {
    files.add(f.regular);
    files.add(f.bold);
  }
  for (const file of files) {
    out[file] = readFileSync(join(dir, file)).toString("base64");
  }
  return out;
}
