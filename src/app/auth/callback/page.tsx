"use client";
import { useEffect, useState } from "react";
import { BsPersonCheck } from "react-icons/bs";
import GateNotice from "@/components/ui/GateNotice";

/**
 * booktol.com sends the visitor back here with their Booktol ID token in the URL fragment
 * (never sent to servers or logs). We remove it from the address at once and hand it to our
 * server, which checks it and keeps it in an HttpOnly cookie.
 */
export default function AuthCallback() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const token = fragment.get("token") ?? "";
    const state = new URLSearchParams(window.location.search).get("state") ?? "";
    window.history.replaceState(null, "", "/auth/callback");
    let cancelled = false;
    (async () => {
      for (let attempt = 0; token && state && attempt < 3 && !cancelled; attempt++) {
        try {
          const r = await fetch("/api/auth/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, state }), credentials: "same-origin" });
          if (r.ok) {
            const { next } = (await r.json()) as { next?: string };
            window.location.replace(next && next.startsWith("/") && !next.startsWith("//") ? next : "/");
            return;
          }
          if (r.status !== 503) break;
        } catch {
          /* network blip: try again */
        }
        await new Promise((res) => setTimeout(res, 600 * (attempt + 1)));
      }
      if (!cancelled) setFailed(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!failed) return <GateNotice testId="gate-signing-in" icon={<BsPersonCheck />} title="Signing you in…" text="Connecting your Booktol account." />;
  return (
    <GateNotice testId="gate-signin-again" icon={<BsPersonCheck />} title="Let's try that again" text="We couldn't finish signing you in. Please sign in to Booktol once more.">
      <a className="btn btn-primary" href="/auth/start" data-testid="gate-signin">
        Sign in to Booktol
      </a>
    </GateNotice>
  );
}
