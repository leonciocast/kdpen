import Link from "next/link";
import React from "react";
import { TOOLS, type ToolKey } from "@/lib/site";

/** Soft blue tool header: icon tile, "Puzzle maker", the tool name and a switcher between the three tools. */
export default function ToolHeader({ tool, actions }: { tool: ToolKey; actions?: React.ReactNode }) {
  const t = TOOLS.find((x) => x.key === tool)!;
  return (
    <div className="bt-tool-header no-print" data-testid="tool-header">
      <span className="bt-tool-tile">
        <img src={`/pm/tile-${tool}.svg`} alt="" width={32} height={32} />
      </span>
      <div className="bt-tool-title">
        <p className="bt-overline">Puzzle maker</p>
        <h1>{t.label}</h1>
        <p className="bt-tool-lead">{t.lead}</p>
      </div>
      <nav className="bt-tool-switch" aria-label="Puzzle tools">
        {TOOLS.map((x) => {
          const on = x.key === tool;
          return (
            <Link key={x.key} href={x.href} className={`bt-tool-tab ${on ? "on" : ""}`} aria-current={on ? "page" : undefined} data-testid={`tool-tab-${x.key}`}>
              <img src={`/pm/tab-${x.key}${on ? "-on" : ""}.svg`} alt="" width={18} height={18} />
              {x.label}
            </Link>
          );
        })}
      </nav>
      {actions}
    </div>
  );
}
