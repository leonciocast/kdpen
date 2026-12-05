"use client";
import { usePathname } from "next/navigation";
import { SITE, toolForPath } from "@/lib/site";

const Chevron = () => <img src="/pm/icon-chevron-right.svg" alt="" width={16} height={16} className="bt-crumb-sep" />;

/**
 * KDP Create › Low content › Activity books › <the open tool>.
 * `gatePath`: when the proxy shows a gate screen at a tool's address, the server renders /upgrade
 * internally; this is the address the visitor asked for, so server and browser agree on the label.
 */
export default function Breadcrumb({ gatePath }: { gatePath?: string | null }) {
  const current = usePathname();
  const path = gatePath && (current === "/upgrade" || current === "/unavailable") ? gatePath : current;
  if (path?.startsWith("/auth/")) return null;
  const tool = toolForPath(path);
  return (
    <div className="bt-crumbs-bar no-print">
      <nav className="bt-shell" aria-label="Breadcrumb">
        <ol className="bt-crumbs">
          <li>
            <a href={SITE.kdpCreate}>KDP Create</a>
            <Chevron />
          </li>
          <li>
            <a href={SITE.lowContent}>Low content</a>
            <Chevron />
          </li>
          <li>
            <a href={SITE.activityBooks}>Activity books</a>
            <Chevron />
          </li>
          <li aria-current="page" data-testid="crumb-current">
            {tool?.label ?? "Puzzle maker"}
          </li>
        </ol>
      </nav>
    </div>
  );
}
