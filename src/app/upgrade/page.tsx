import type { Metadata } from "next";
import { headers } from "next/headers";
import RetryButton from "@/components/ui/RetryButton";
import ActivityPreviewArt from "@/components/site/ActivityPreviewArt";
import { pricingUrl } from "@/lib/auth/config";
import { safeNext } from "@/lib/auth/login";
import { NEXT_HEADER } from "@/lib/auth/responses";
import { getViewer } from "@/lib/auth/viewer";
import { SITE } from "@/lib/site";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Booktol plan", robots: { index: false } };

const INCLUDED = ["Word search, Sudoku and Crossword makers", "Print-ready KDP PDFs with answer keys and page numbers", "Trim sizes 6\" × 9\", 8.5\" × 11\" and A4, with optional bleed", "Templates you can customize, save and reuse"];

/** Shown (at the address they asked for) to signed-in Booktol users without an active plan. No prices here: plans live on booktol.com. */
export default async function Upgrade() {
  const next = safeNext((await headers()).get(NEXT_HEADER));
  const viewer = await getViewer();
  return (
    <div className="container bt-page" data-testid="gate-upgrade">
      <section className="bt-upgrade">
        <div className="bt-upgrade-copy">
          <span className="bt-tool-tile bt-lock-tile">
            <img src="/pm/icon-lock.svg" alt="" width={28} height={28} />
          </span>
          <div className="bt-upgrade-title">
            <p className="bt-overline">Puzzle maker</p>
            <h1>Upgrade to use the puzzle maker</h1>
            <p className="bt-tool-lead">Word search, Sudoku and Crossword are creator tools. They come with a paid Booktol plan.</p>
          </div>
          <div className="bt-included">
            <p>What you get</p>
            <ul>
              {INCLUDED.map((t) => (
                <li key={t}>
                  <img src="/pm/icon-circle-check.svg" alt="" width={18} height={18} />
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="bt-upgrade-actions">
            <a className="btn btn-primary btn-lg" href={pricingUrl()} data-testid="gate-pricing">
              See plans
            </a>
            <a className="btn btn-lg bt-text-btn" href={SITE.activityBooks} data-testid="gate-back">
              Back to Activity books
            </a>
          </div>
          <div className="bt-upgrade-note">
            {viewer ? <>You&apos;re signed in as {viewer.email}. </> : null}
            Already subscribed? <RetryButton label="I already have a plan" recheck={next} inline />. Questions? <a href={SITE.support}>Contact support</a>.
          </div>
        </div>
        <div className="bt-upgrade-art" aria-hidden="true">
          <ActivityPreviewArt />
        </div>
      </section>
    </div>
  );
}
