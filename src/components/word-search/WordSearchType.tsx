"use client";
import React, { useEffect, useState } from "react";

export type WordSearchKind = "mystery" | "classic";

/** The chosen type, kept in the address (?type=…) so reloads and links keep it. undefined = not read yet. */
export function useWordSearchType(): [WordSearchKind | null | undefined, (k: WordSearchKind | null) => void] {
  const [kind, setKindState] = useState<WordSearchKind | null | undefined>(undefined);
  useEffect(() => {
    const read = () => {
      const t = new URLSearchParams(window.location.search).get("type");
      setKindState(t === "mystery" || t === "classic" ? t : null);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const setKind = (k: WordSearchKind | null) => {
    const url = new URL(window.location.href);
    if (k) url.searchParams.set("type", k);
    else url.searchParams.delete("type");
    window.history.pushState(null, "", url.toString());
    setKindState(k);
    window.scrollTo({ top: 0 });
  };
  return [kind, setKind];
}
