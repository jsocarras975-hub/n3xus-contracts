import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "N3xUs Contracts",
  description: "Send N3xUs client agreements for electronic signature.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="topbar">
          <div className="brand">
            N3<span>x</span>Us Contracts
          </div>
          <nav>
            <Link href="/">Dashboard</Link>
            <Link href="/envelopes/new">New envelope</Link>
          </nav>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
