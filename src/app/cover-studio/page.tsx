import type { Metadata } from "next";
import React, { Suspense } from "react";
import StandaloneCoverStudio from "@/components/books/StandaloneCoverStudio";

export const metadata: Metadata = {
  title: "KDP Cover Studio",
  description:
    "Standalone Amazon KDP Cover Studio for Low Content, Medium Content, and High Content books.",
};

export default function CoverStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="container py-5 text-center" aria-busy="true">
          <p className="text-muted mb-0">Loading KDP Cover Studio…</p>
        </div>
      }
    >
      <StandaloneCoverStudio />
    </Suspense>
  );
}
