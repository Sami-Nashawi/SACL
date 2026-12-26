import { displayLayerName, displayLineName } from "./utility";

// Admin "Colours and lines" list logic, kept pure so it can be tested without the
// page: numeric sort ("Electrical 2" before "Electrical 10"), search across the
// shown name/kind and the raw drawing names, and paging so a 5,474-line layout
// never renders every row (each with Rename/Delete) at once.
export const ADMIN_LINES_PAGE = 50;

export type AdminLine = { id: string; name: string; layer: string; lengthM: number };

const trailingNumber = (name: string) => {
  const m = name.match(/(\d+)\s*$/);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
};
const baseName = (name: string) => name.replace(/\s*\d+\s*$/, "").toLowerCase();

export function sortAdminLines<T extends AdminLine>(lines: T[]): T[] {
  return [...lines].sort((a, b) => {
    const an = displayLineName(a.name, a.layer), bn = displayLineName(b.name, b.layer);
    return baseName(an).localeCompare(baseName(bn)) || trailingNumber(an) - trailingNumber(bn) || an.localeCompare(bn);
  });
}

export function filterAdminLines<T extends AdminLine>(lines: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return lines;
  return lines.filter((c) =>
    `${displayLineName(c.name, c.layer)} ${displayLayerName(c.layer, c.name)} ${c.name} ${c.layer}`.toLowerCase().includes(q));
}

export function pageAdminLines<T extends AdminLine>(lines: T[], query: string, shown: number) {
  const all = sortAdminLines(filterAdminLines(lines, query));
  return { total: all.length, rows: all.slice(0, Math.max(ADMIN_LINES_PAGE, shown)) };
}
