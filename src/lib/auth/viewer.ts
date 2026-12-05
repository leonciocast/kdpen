import { cookies } from "next/headers";
import { authConfig, sessionCookieName } from "./config";

export interface Viewer {
  email: string;
  initial: string;
}

/**
 * Who is signed in, for display only (the avatar initial and "Signed in as").
 * The proxy has already verified the session token before any tool page renders;
 * this only reads the email claim from it and never trusts it for access.
 */
export async function getViewer(): Promise<Viewer | null> {
  // Read the cookies first: it keeps every page per-request (never prerendered with no viewer).
  const jar = await cookies();
  const cfg = authConfig();
  if (!cfg) return null;
  const raw = jar.get(sessionCookieName(cfg))?.value;
  if (!raw || raw.length > 8192) return null;
  try {
    const payload = JSON.parse(Buffer.from(raw.split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: unknown };
    const email = typeof payload.email === "string" && payload.email.length <= 254 && payload.email.includes("@") ? payload.email : "";
    if (!email) return null;
    return { email, initial: email.trim().charAt(0).toUpperCase() || "B" };
  } catch {
    return null;
  }
}
