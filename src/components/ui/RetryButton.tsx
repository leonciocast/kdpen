"use client";
import { useEffect, useState } from "react";

/** Reloads the page the visitor asked for (the gate screens are shown at that same address). */
export default function RetryButton({ label, primary, auto }: { label: string; primary?: boolean; auto?: boolean }) {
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
  return (
    <button
      type="button"
      className={`btn ${primary ? "btn-primary" : "btn-light"}`}
      data-testid="gate-retry"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        location.reload();
      }}
    >
      {busy ? "Checking…" : label}
    </button>
  );
}
