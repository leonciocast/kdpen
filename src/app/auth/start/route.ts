import type { NextRequest } from "next/server";
import { authConfig } from "@/lib/auth/config";
import { safeNext } from "@/lib/auth/login";
import { gateScreen, startLogin } from "@/lib/auth/responses";

export const dynamic = "force-dynamic";

/** "Sign in" buttons land here: go to Booktol sign-in, then back to ?next=. */
export function GET(req: NextRequest) {
  const cfg = authConfig();
  if (!cfg) return gateScreen(req, "/unavailable", 503);
  return startLogin(cfg, safeNext(req.nextUrl.searchParams.get("next")));
}
