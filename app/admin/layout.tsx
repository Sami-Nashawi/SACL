import type { Metadata } from "next";

export const metadata: Metadata = { title: "Manage layouts · Cable Locator" };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return children;
}
