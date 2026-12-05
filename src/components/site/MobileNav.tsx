"use client";
import { useState } from "react";
import { TbMenu2, TbX } from "react-icons/tb";

/** Phone-size menu button for Products / Pricing / Support. */
export default function MobileNav({ links }: { links: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bt-mobile-nav">
      <button type="button" className="bt-menu-toggle" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? <TbX size={24} strokeWidth={1.5} /> : <TbMenu2 size={24} strokeWidth={1.5} />}
      </button>
      {open && (
        <nav className="bt-mobile-links" aria-label="Booktol">
          {links.map((l) => (
            <a key={l.label} href={l.href}>
              {l.label}
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}
