"use client";
import { useEffect, useId, useRef, useState } from "react";
import { SITE } from "@/lib/site";
import type { Viewer } from "@/lib/auth/viewer";

/** Avatar with the user's initial; opens Account, Billing and Sign out. */
export default function AccountMenu({ viewer }: { viewer: Viewer }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <div className="bt-account" ref={ref}>
      <button type="button" className="bt-account-btn" aria-haspopup="menu" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} data-testid="account-button">
        <span className="bt-avatar" aria-hidden="true">
          {viewer.initial}
        </span>
        <img className="bt-chevron" src="/pm/icon-chevron-down.svg" alt="" width={16} height={16} />
        <span className="visually-hidden">Account menu</span>
      </button>
      {open && (
        <div className="bt-menu" role="menu" id={id} data-testid="account-menu">
          <div className="bt-menu-head">
            <span>Signed in as</span>
            <strong>{viewer.email}</strong>
          </div>
          <hr />
          <a role="menuitem" href={SITE.account} data-testid="menu-account">
            <img src="/pm/icon-user-circle.svg" alt="" width={18} height={18} /> Account
          </a>
          <a role="menuitem" href={SITE.billing} data-testid="menu-billing">
            <img src="/pm/icon-receipt.svg" alt="" width={18} height={18} /> Billing
          </a>
          <hr />
          <a role="menuitem" href={SITE.signOut} data-testid="menu-signout">
            <img src="/pm/icon-logout.svg" alt="" width={18} height={18} /> Sign out
          </a>
        </div>
      )}
    </div>
  );
}
