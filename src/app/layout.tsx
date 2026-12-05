import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "bootstrap/dist/css/bootstrap.min.css";
import "./globals.css";
import "./booktol.css";
import "./ai.css";
import SiteHeader from "@/components/site/SiteHeader";
import Breadcrumb from "@/components/site/Breadcrumb";
import SiteFooter from "@/components/site/SiteFooter";
import AppToaster from "@/components/ui/AppToaster";
import UpdateNotice from "@/components/ui/UpdateNotice";
import { headers } from "next/headers";
import { getViewer } from "@/lib/auth/viewer";
import { NEXT_HEADER } from "@/lib/auth/responses";

const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Booktol puzzle maker", template: "%s · Booktol" },
  description: "Create word search, crossword and sudoku puzzles and export print-ready KDP book interiors with Booktol.",
  applicationName: "Booktol",
  // The approved Booktol mark, the same files booktol.com serves (apps/booktol-www/public).
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  manifest: "/site.webmanifest",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  const gatePath = (await headers()).get(NEXT_HEADER)?.split("?")[0] ?? null;
  return (
    <html lang="en">
      <body className={jakarta.className} suppressHydrationWarning>
        <a href="#main" className="visually-hidden-focusable btn btn-primary position-absolute m-2" style={{ zIndex: 2000 }}>
          Skip to content
        </a>
        <SiteHeader viewer={viewer} />
        <Breadcrumb gatePath={gatePath} />
        <main id="main">{children}</main>
        <SiteFooter />
        <AppToaster />
        <UpdateNotice />
      </body>
    </html>
  );
}
