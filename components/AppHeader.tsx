"use client";
import Link from "next/link";
import type { ReactNode } from "react";
import AccountMenu from "@/components/AccountMenu";
import Logo from "@/components/Logo";

// The sticky top bar every screen shares: optional back arrow, title, and a right-hand slot
// (the account menu by default; the locate screen puts its GPS pill there).
export default function AppHeader({ title, back = false, right }: { title: string; back?: boolean; right?: ReactNode }) {
  return (
    <header className="app">
      <div className="appinner">
        {back && <Link href="/" className="back" aria-label="Back to layouts"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M14.5 5.5 8 12l6.5 6.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"/></svg></Link>}
        <span className={`brand${back ? " title-ellipsis" : ""}`}><Logo size={30} />{title}</span>
        {right ?? <AccountMenu />}
      </div>
    </header>
  );
}
