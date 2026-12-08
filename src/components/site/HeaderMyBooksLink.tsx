"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import React from "react";
import { useSavedBooks } from "@/components/books/useSavedBooks";

export default function HeaderMyBooksLink({ mobile = false, onNavigate }: { mobile?: boolean; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { count, cloudSync } = useSavedBooks();
  const isActive = pathname === "/books" || pathname?.startsWith("/books/");

  return (
    <Link
      href="/books"
      onClick={onNavigate}
      aria-current={isActive ? "page" : undefined}
      className={`bt-header-mybooks ${isActive ? "active" : ""} ${mobile ? "mobile" : ""}`}
      data-testid={mobile ? "site-header-my-books-mobile" : "site-header-my-books"}
      title={
        cloudSync.status === "synced"
          ? `My Books (${count}) · Synced to your Booktol account`
          : `My Books (${count})`
      }
    >
      <span>My Books</span>
      {count > 0 && <span className="bt-header-books-count">{count}</span>}
    </Link>
  );
}
