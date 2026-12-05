import type { Metadata } from "next";
import { BsStars } from "react-icons/bs";
import GateNotice from "@/components/ui/GateNotice";
import RetryButton from "@/components/ui/RetryButton";
import { headers } from "next/headers";
import { pricingUrl } from "@/lib/auth/config";
import { safeNext } from "@/lib/auth/login";
import { NEXT_HEADER } from "@/lib/auth/responses";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Booktol plan", robots: { index: false } };

/** Shown (at the address they asked for) to signed-in Booktol users without an active plan. */
export default async function Upgrade() {
  const next = safeNext((await headers()).get(NEXT_HEADER));
  return (
    <GateNotice
      testId="gate-upgrade"
      icon={<BsStars />}
      title="Creator tools come with a Booktol plan"
      text="Word search, sudoku and crossword books are part of every Booktol plan. Choose a plan to start creating."
    >
      <a className="btn btn-primary" href={pricingUrl()} data-testid="gate-pricing">
        See Booktol plans
      </a>
      <RetryButton label="I already have a plan" recheck={next} />
    </GateNotice>
  );
}
