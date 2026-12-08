"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE, toolForPath } from "@/lib/site";

const Chevron = () => <img src="/pm/icon-chevron-right.svg" alt="" width={16} height={16} className="bt-crumb-sep" />;

/**
 * Clean Figma / Modernize breadcrumb bar (`KDP Create › ...`).
 * `My Books` now lives directly in the top `SiteHeader` next to `Products`, so no duplicate pills clutter this bar.
 */
export default function Breadcrumb({ gatePath }: { gatePath?: string | null }) {
  const current = usePathname();
  const path = gatePath && (current === "/upgrade" || current === "/unavailable") ? gatePath : current;
  if (path?.startsWith("/auth/")) return null;
  const tool = toolForPath(path);
  const isBooks = path === "/books" || path?.startsWith("/books/");
  const isCoverStudio = path === "/cover-studio" || path?.startsWith("/cover-studio/");
  const currentLabel = isBooks
    ? "My Books"
    : isCoverStudio
      ? "Cover Studio"
      : tool?.label ?? "Puzzle maker";

  return (
    <div className="bt-crumbs-bar no-print">
      <nav className="bt-shell" aria-label="Breadcrumb">
        <ol className="bt-crumbs">
          <li>
            <a href={SITE.kdpCreate}>KDP Create</a>
            <Chevron />
          </li>
          {isCoverStudio ? (
            <li>
              <Link href="/books">My Books</Link>
              <Chevron />
            </li>
          ) : !isBooks ? (
            <>
              <li>
                <a href={SITE.lowContent}>Low content</a>
                <Chevron />
              </li>
              <li>
                <a href={SITE.activityBooks}>Activity books</a>
                <Chevron />
              </li>
            </>
          ) : null}
          <li aria-current="page" data-testid="crumb-current">
            {currentLabel}
          </li>
        </ol>
      </nav>
    </div>
  );
}
