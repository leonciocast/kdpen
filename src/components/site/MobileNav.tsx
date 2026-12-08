"use client";
import { useState } from "react";
import { TbMenu2, TbX } from "react-icons/tb";
import HeaderMyBooksLink from "./HeaderMyBooksLink";

/** Phone-size menu button for Products / My Books / Pricing / Support. */
export default function MobileNav({
  productHref,
  links,
}: {
  productHref?: string;
  links: { href: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="bt-mobile-nav">
      <button
        type="button"
        className="bt-menu-toggle"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {open ? <TbX size={24} strokeWidth={1.5} /> : <TbMenu2 size={24} strokeWidth={1.5} />}
      </button>
      {open && (
        <nav className="bt-mobile-links" aria-label="Booktol">
          {productHref && <a href={productHref}>Products</a>}
          <HeaderMyBooksLink mobile onNavigate={() => setOpen(false)} />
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
