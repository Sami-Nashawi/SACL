import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState } from "@/components/ui";

export const metadata: Metadata = { title: "Page not found · Cable Locator" };

export default function NotFound() {
  return <main className="narrow centered"><EmptyState title="Page not found" text="That page does not exist or was moved." action={<Link className="btn primary" href="/">Back to layouts</Link>} /></main>;
}
