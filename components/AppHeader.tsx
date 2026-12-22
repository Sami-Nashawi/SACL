"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import AccountMenu from "@/components/AccountMenu";

// The sticky top bar every screen shares: optional back arrow, title, and a right-hand slot
// (the account menu by default; the locate screen puts its GPS pill there).
export default function AppHeader({ title, back = false, right }: { title: string; back?: boolean; right?: ReactNode }) {
  return (
    <header className="app">
      {back && <Link href="/" className="back" aria-label="Back to layouts">‹</Link>}
      <span className={`brand${back ? " title-ellipsis" : ""}`}>{title}</span>
      {right ?? <AccountMenu />}
    </header>
  );
}
