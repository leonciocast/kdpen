import { describe, expect, test } from "vitest";
import { SITE, TOOLS, toolForPath } from "@/lib/site";

describe("Booktol site links", () => {
  test("breadcrumb, account and pricing go to booktol.com", () => {
    expect(SITE.kdpCreate).toBe("https://booktol.com/kdp-create");
    expect(SITE.lowContent).toBe("https://booktol.com/kdp-create/low-content");
    expect(SITE.activityBooks).toBe("https://booktol.com/kdp-create/low-content/activity-books");
    expect(SITE.pricing).toBe("https://booktol.com/frontend-pages/pricing");
    expect(SITE.signOut).toBe("/auth/signout");
    for (const u of [SITE.account, SITE.billing]) expect(u.startsWith("https://booktol.com/")).toBe(true);
  });
  test("the open tool is found from the address", () => {
    expect(toolForPath("/word-search")?.label).toBe("Word search");
    expect(toolForPath("/sudoku")?.label).toBe("Sudoku");
    expect(toolForPath("/cross-word")?.label).toBe("Crossword");
    expect(toolForPath("/word-searchx")).toBeNull();
    expect(toolForPath("/")).toBeNull();
    expect(TOOLS.map((t) => t.label)).toEqual(["Word search", "Sudoku", "Crossword"]);
  });
});
