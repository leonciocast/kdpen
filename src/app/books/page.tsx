import type { Metadata } from "next";
import BooksHub from "@/components/books/BooksHub";

export const metadata: Metadata = {
  title: "My Books & KDP Sessions",
  description:
    "Manage saved Low Content, Medium Content, and High Content KDP books — edit covers, update titles, change themes, and clone series volumes.",
};

export default function BooksPage() {
  return <BooksHub />;
}
