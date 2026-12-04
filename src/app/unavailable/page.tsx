import type { Metadata } from "next";
import { BsHourglassSplit } from "react-icons/bs";
import GateNotice from "@/components/ui/GateNotice";
import RetryButton from "@/components/ui/RetryButton";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "One moment", robots: { index: false } };

/** The plan check couldn't be reached after a few quiet retries. Never opens the tools without it. */
export default function Unavailable() {
  return (
    <GateNotice testId="gate-unavailable" icon={<BsHourglassSplit />} title="One moment" text="We're confirming your Booktol plan. This is taking a little longer than usual. Please try again in a moment.">
      <RetryButton label="Try again" primary auto />
    </GateNotice>
  );
}
