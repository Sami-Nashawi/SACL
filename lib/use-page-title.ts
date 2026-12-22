"use client";
import { useEffect } from "react";

// Sets the browser tab title for a page, e.g. usePageTitle("Layouts").
export function usePageTitle(title: string) {
  useEffect(() => { document.title = `${title} · Cable Locator`; }, [title]);
}
