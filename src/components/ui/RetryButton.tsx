"use client";
import { useEffect, useState } from "react";

/**
 * Reloads the page the visitor asked for (the gate screens are shown at that same address).
 * `recheck` (the page to return to): ask booktol.com again right now, through /auth/recheck
 * (skips the gate's short memory of the last answer). A plain form, so it works before scripts load.
 */
export default function RetryButton({ label, primary, auto, recheck, inline }: { label: string; primary?: boolean; auto?: boolean; recheck?: string; inline?: boolean }) {
  const [busy, setBusy] = useState(false);
  // On the "one moment" screen, quietly try once more by itself after a short pause.
  useEffect(() => {
    if (!auto) return;
    const key = `pz_retry:${location.pathname}${location.search}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    const t = window.setTimeout(() => location.reload(), 8000);
    return () => window.clearTimeout(t);
  }, [auto]);
  const cls = inline ? "bt-inline-link" : `btn ${primary ? "btn-primary" : "btn-light"}`;
  if (recheck) {
    return (
      <form method="get" action="/auth/recheck" className={inline ? "bt-inline-form" : "d-inline"} onSubmit={() => setBusy(true)}>
        <input type="hidden" name="next" value={recheck} />
        <button type="submit" className={cls} data-testid="gate-retry" disabled={busy}>
          {busy ? "Checking…" : label}
        </button>
      </form>
    );
  }
  return (
    <button type="button" className={cls} data-testid="gate-retry" disabled={busy} onClick={() => {
      setBusy(true);
      location.reload();
    }}>
      {busy ? "Checking…" : label}
    </button>
  );
}
