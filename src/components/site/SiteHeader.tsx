import { SITE } from "@/lib/site";
import type { Viewer } from "@/lib/auth/viewer";
import AccountMenu from "./AccountMenu";
import MobileNav from "./MobileNav";

const NAV = [
  { href: SITE.kdpCreate, label: "Products" },
  { href: SITE.pricing, label: "Pricing" },
  { href: SITE.support, label: "Support" },
];

/** Booktol header, signed in: logo, Products / Pricing / Support, and the avatar menu (no Sign in button). */
export default function SiteHeader({ viewer }: { viewer: Viewer | null }) {
  return (
    <header className="bt-header no-print">
      <div className="bt-shell bt-header-row">
        <a href={SITE.home} className="bt-brand" aria-label="Booktol home">
          {/* The approved Booktol logo (same file as booktol.com: apps/booktol-www/public/brand/booktol-logo-horizontal-40.svg). */}
          <img src="/pm/booktol-logo.svg" alt="Booktol" width={136} height={32} />
        </a>
        <span className="bt-spacer" />
        <nav className="bt-nav" aria-label="Booktol">
          {NAV.map((n) => (
            <a key={n.label} href={n.href}>
              {n.label}
            </a>
          ))}
        </nav>
        {viewer && <AccountMenu viewer={viewer} />}
        <MobileNav links={NAV} />
      </div>
    </header>
  );
}
