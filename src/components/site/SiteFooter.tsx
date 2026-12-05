import { SITE } from "@/lib/site";

type Item = { label: string; href?: string };
const COLUMNS: { title: string; items: Item[] }[] = [
  { title: "Get Started", items: [{ label: "Insights Dashboard" }, { label: "Competitor Keyword Analyzer" }, { label: "Amazon Ads Keyword Tracker" }, { label: "Ranking Trends" }] },
  { title: "Tools", items: [{ label: "Product Research" }, { label: "Keyword Research" }, { label: "Title & Subtitle Optimization" }, { label: "Niche Opportunity Finder" }] },
  { title: "Resources", items: [{ label: "Publishing Academy" }, { label: "Keyword Strategy Guide" }, { label: "Amazon Glossary" }] },
  { title: "Help Center and Support", items: [{ label: "Submit a Request", href: SITE.support }, { label: "Knowledge Base" }, { label: "Account and Billing", href: SITE.billing }, { label: "Contact Us", href: SITE.support }] },
];

/** Booktol site footer (www "Full" style). Only items with a live booktol.com page are links. */
export default function SiteFooter() {
  return (
    <footer className="bt-footer no-print">
      <div className="bt-shell">
        <div className="bt-footer-top">
          <p className="bt-footer-pitch">Never miss insights into the publishing industry</p>
          <div className="bt-footer-cols">
            {COLUMNS.map((c) => (
              <div key={c.title} className="bt-footer-col">
                <p className="bt-footer-title">{c.title}</p>
                {c.items.map((i) => (i.href ? <a key={i.label} href={i.href}>{i.label}</a> : <span key={i.label}>{i.label}</span>))}
              </div>
            ))}
          </div>
        </div>
        <hr />
        <p className="bt-footer-legal">© {new Date().getFullYear()} Booktol. All Rights Reserved</p>
      </div>
    </footer>
  );
}
