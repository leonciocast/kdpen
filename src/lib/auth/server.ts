/** Route-level check (defense in depth behind the proxy): every API route calls this first. */
import { authConfig, recheckCookieName, sessionCookieName } from "./config";
import { apiDenied, decide } from "./gate";
import type { BooktolUser } from "./token";

export function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export async function requirePaid(request: Request): Promise<{ user: BooktolUser; denied?: undefined } | { user?: undefined; denied: Response }> {
  const cfg = authConfig();
  if (!cfg) return { denied: apiDenied("unavailable") };
  const cookies = request.headers.get("cookie");
  const d = await decide(readCookie(cookies, sessionCookieName(cfg)), { cfg }, readCookie(cookies, recheckCookieName(cfg)) ?? "");
  if (d.kind === "paid") return { user: d.user };
  return { denied: apiDenied(d.kind) };
}
