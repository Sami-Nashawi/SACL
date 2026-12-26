// Clean utility categories. Drawings name kinds in drawing-speak ("ET etisalat DUCT",
// "ST 16m Ex. 2x600 HPS", "EL-SE Existing_132kV_UGL"); on site the engineer wants
// "Etisalat", "Street Light", "Electrical". Saved layouts keep their raw layer names in
// the database — this mapping is applied when lines are shown/grouped, so existing
// layouts get clean names with no re-upload. Anything unrecognised keeps its original
// name (never hidden under a generic "Other"), coloured grey.
export type UtilityCategory = { name: string; color: string };

export const UTILITY_CATEGORIES: UtilityCategory[] = [
  { name: "Electrical", color: "#d32f2f" },       // red
  { name: "Street Light", color: "#ef6c00" },     // orange
  { name: "Etisalat", color: "#7b1fa2" },         // purple (ET / ETC)
  { name: "DU", color: "#c2185b" },               // magenta-pink, distinct from Electrical red
  { name: "Telephone", color: "#00838f" },        // dark cyan, distinct from Etisalat purple
  { name: "Water", color: "#1565c0" },            // deep blue
  { name: "Irrigation", color: "#2e7d32" },       // green
  { name: "Sewerage", color: "#6d4c41" },         // brown
  { name: "Storm Water", color: "#29b6f6" },      // light sky blue, distinct from Water
  { name: "Gas", color: "#fdd835" },              // bright yellow, distinct from Street Light orange
  { name: "District Cooling", color: "#4dd0e1" }, // pale cyan
  { name: "Traffic", color: "#3949ab" },          // indigo
];
const byName = new Map(UTILITY_CATEGORIES.map((c) => [c.name, c]));
export const categoryColor = (name: string) => byName.get(name)?.color ?? null;
export const categoryOrder = (name: string) => {
  const base = name.replace(/\s*\(Proposed\)$/i, ""); // "Storm Water (Proposed)" sorts with Storm Water
  const i = UTILITY_CATEGORIES.findIndex((c) => c.name === base);
  return i < 0 ? UTILITY_CATEGORIES.length : i;
};
export const OTHER_COLOR = "#546e7a"; // grey for unrecognised kinds

// Unrecognised kinds each get their own muted shade, chosen deterministically from
// the kind name, so "AN-GS 0" and "AN-GS INT" do not look like the same kind while
// the same kind is the same shade on every screen. Muted on purpose: an unknown
// kind must never borrow a real utility's bright colour.
export const UNMAPPED_COLORS = ["#546e7a", "#7a5c48", "#5f7355", "#6a5a7a", "#4f7a72", "#96604a", "#5a6e96", "#7a6a3f"];
export function unmappedColor(kind: string): string {
  const name = (kind ?? "").trim().toUpperCase() || "OTHER";
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) { h ^= name.charCodeAt(i); h = Math.imul(h, 16777619); }
  return UNMAPPED_COLORS[(h >>> 0) % UNMAPPED_COLORS.length];
}
// The colour a shown kind gets before any admin choice: its category's standard
// colour, or its own muted shade when unrecognised.
export const kindColor = (shownKind: string) => categoryColor(shownKind) ?? unmappedColor(shownKind);

const cat = (name: string) => byName.get(name) as UtilityCategory;
const tokens = (s: string) => s.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);

// Source-drawing prefix: the first token of the saved layer ("ET etisalat DUCT" -> ET,
// "EL-SE ..." -> EL, "WA-EWA ..." -> WA, "GS-EM ..." -> GS). Exact token only, so
// "ST" (street light) never matches inside SWD or STREET, and ET never matches ETC by
// accident (ETC is listed itself).
const PREFIX: Record<string, string> = {
  ET: "Etisalat", ETC: "Etisalat", DU: "DU", EL: "Electrical", ST: "Street Light",
  SL: "Street Light", IRR: "Irrigation", SWD: "Storm Water", SSD: "Storm Water",
  SEW: "Sewerage", WA: "Water", PW: "Water", GS: "Gas", TEL: "Telephone",
  DC: "District Cooling", ITS: "Traffic",
};

// Keyword rules, in two strengths. EXPLICIT words name the utility/operator itself
// ("PROPOSED ETISALAT LINE" inside a DU drawing is Etisalat, not DU), so they beat the
// source prefix. INDICATIVE words name a component (OHL, FEEDER, WATER) that several
// utilities share — a street-light OHL is still Street Light — so they only decide
// when there is no telling prefix. Short codes match whole tokens only ("tel" in
// HOTEL and "lv" in VALVE do not count); long compounds match as substrings because
// drawings glue them together (ELECTRICCABLEMARKER, TELEPHONEOVERHEADLINE, GASPIPE).
function byExplicitKeyword(t: string[]): UtilityCategory | null {
  const has = (...ws: string[]) => ws.some((w) => t.includes(w));
  const joined = t.join(" "), squashed = t.join("");
  if (squashed.includes("STREETLIGHT") || joined.includes("STREET LIGHT") || has("LIGHTING", "LTG", "SL")) return cat("Street Light");
  if (squashed.includes("ETISALAT") || has("ETC", "ET")) return cat("Etisalat");
  if (has("DU")) return cat("DU");
  // Storm before water, so "STORM WATER" / "SURFACE WATER" are never potable water.
  if (has("SWD", "SSD", "STORM", "DRAINAGE", "GULLY", "SOAKAWAY") || joined.includes("SURFACE WATER")) return cat("Storm Water");
  if (has("SEW", "SEWER", "SEWERAGE", "FOUL") || squashed.includes("SEPTIC")) return cat("Sewerage");
  if (has("IRR", "IRRIGATION", "TSE")) return cat("Irrigation");
  if (has("GS", "GAS", "LPG", "SNG") || squashed.includes("GASPIPE") || (has("FUEL", "FULE") && has("PIPE", "JET", "LINE"))) return cat("Gas"); // "Fule" as spelled in the drawing
  if (squashed.includes("ELECTRIC") || squashed.includes("POWERLINE") || squashed.includes("TRANSMISSION") ||
      has("EL", "ELEC", "PWR", "POWER", "DEWA", "SEWA", "FEWA", "TRANSCO") ||
      t.some((w) => /^\d+KV$/.test(w) || w === "KV")) return cat("Electrical");
  if (squashed.includes("TELEPHONE") || has("TEL", "TELECOM")) return cat("Telephone");
  if (joined.includes("DISTRICT COOLING") || has("COOLING", "CHW", "TABREED", "EMPOWER", "DC")) return cat("District Cooling");
  if (has("TRAFFIC", "SIGNAL", "ITS")) return cat("Traffic");
  // "WATER" alone is not explicit (an irrigation water main is Irrigation); the WA/PW
  // codes and POTABLE do name the water utility.
  if (has("WA", "PW", "POTABLE")) return cat("Water");
  return null;
}

function byIndicativeKeyword(t: string[]): UtilityCategory | null {
  const has = (...ws: string[]) => ws.some((w) => t.includes(w));
  if (has("DRAIN")) return cat("Storm Water");
  if (has("PYLON", "SUBSTATION", "FEEDER", "OHL", "UGL", "LV", "MV", "HV")) return cat("Electrical");
  if (has("FIBER", "FIBRE", "FIB", "COMM", "ELV")) return cat("Telephone");
  if (has("WATER", "WTR")) return cat("Water");
  return null;
}

const byKeyword = (t: string[]) => byExplicitKeyword(t) ?? byIndicativeKeyword(t);

// Does the layer itself name a utility (not just sit in a utility drawing)? The
// source prefix token is not read again, so "ST Defpoints" names no utility while
// "ROAD_CROSSING_PW" names Water. Used to keep drawing furniture unticked even
// inside a utility drawing.
export function hasExplicitUtility(rawLayer: string): boolean {
  const t = tokens((rawLayer ?? "").trim());
  if (t[0] === "AN" && t[1] === "GS") {
    let rest = t.slice(2);
    while (rest[0] === "AN" && rest[1] === "GS") rest = rest.slice(2);
    return byExplicitKeyword(rest) !== null;
  }
  return byExplicitKeyword(PREFIX[t[0]] ? t.slice(1) : t) !== null;
}

// Proposed / future work is not in the ground yet. The uploader shows it as its own
// kind ("Storm Water (Proposed)") so the admin can untick it in one box — but it starts
// ticked like everything else: the choice is the admin's, never forced. Whole tokens
// only: PROPOSED, PROPOSAL, FUTURE and the abbreviations PROP and PRO as their own
// segment ("DU_PRO_JRC_BOX", "PRO-WO") count; "PRO" inside another word (PROFILE,
// APPROVED) does not.
export function isProposedWork(rawLayer: string): boolean {
  return tokens(rawLayer ?? "").some((w) => w === "PROPOSED" || w === "PROPOSAL" || w === "FUTURE" || w === "PROP" || w === "PRO");
}

// The clean category for a raw saved layer / drawing layer, or null when unrecognised.
export function utilityCategory(rawLayer: string): UtilityCategory | null {
  const raw = (rawLayer ?? "").trim();
  if (!raw) return null;
  if (byName.has(raw)) return cat(raw); // already clean (future uploads save the category)
  const t = tokens(raw);
  // AN-GS is a mixed source: strip its prefix so the GS token cannot claim every layer
  // for Gas, then read the rest by keyword ("AN-GS INT" stays unrecognised).
  if (t[0] === "AN" && t[1] === "GS") {
    let rest = t.slice(2);
    while (rest[0] === "AN" && rest[1] === "GS") rest = rest.slice(2); // source + layer can repeat it
    return byKeyword(rest);
  }
  const prefix = PREFIX[t[0]];
  if (prefix) {
    // An explicit utility named in the rest of the layer beats the drawing it sits in
    // ("DU PROPOSED ETISALAT LINE" -> Etisalat). The first token is the prefix itself,
    // so it is not read again; generic layers ("DU DUCT", "ET BOX") keep the prefix.
    return byExplicitKeyword(t.slice(1)) ?? cat(prefix);
  }
  return byKeyword(t);
}

// What a kind is called on screen: its clean category, or its original name when
// unrecognised (so nothing is hidden), or "Other" for a blank layer.
export function displayLayerName(rawLayer: string, lineName?: string): string {
  const raw = (rawLayer ?? "").trim();
  const category = utilityCategory(raw);
  if (category) {
    // Proposed work stays visibly proposed on site (striped chip, dashed map line),
    // not silently merged into the existing utility.
    return /\(Proposed\)$/i.test(raw) ? `${category.name} (Proposed)` : category.name;
  }
  // A blank/generic saved layer ("Other", "0") with a telling line name ("ETC 1",
  // "Etisalat 1") shows that utility instead of a misleading grey "Other".
  if ((!raw || /^(other|0)$/i.test(raw)) && lineName) {
    const fromName = utilityCategory(lineName);
    if (fromName) return fromName.name;
  }
  return raw || "Other";
}
export const isProposedKind = (shownKind: string) => /\(Proposed\)$/i.test(shownKind ?? "");

// A line's display name. Auto-named lines carry the raw kind ("ET etisalat DUCT 12");
// those become "Etisalat 12". A name the admin renamed by hand does not match the auto
// pattern and is shown exactly as saved.
export function displayLineName(name: string, rawLayer: string): string {
  const category = utilityCategory(rawLayer);
  const layer = (rawLayer ?? "").trim();
  const shown = category ? displayLayerName(layer) : null;
  if (!category || !layer || shown === layer) return name;
  if (name === layer) return shown as string;
  const m = name.startsWith(layer) ? name.slice(layer.length).match(/^\s*-?\s*(?:part\s*)?(\d+)$/i) : null;
  return m ? `${shown} ${m[1]}` : name;
}

// Admin-chosen colours are stored with a "!" marker ("!#123456") so they can be told
// apart from the colour the uploader guessed and saved on every line. A marked colour
// wins over the category's standard colour; an unmarked saved colour does not (that is
// what lets existing layouts pick up the standard category colours with no re-upload).
export const ADMIN_COLOR = /^!#[0-9a-fA-F]{6}$/;
export const adminColorOf = (color: string) => (ADMIN_COLOR.test(color ?? "") ? color.slice(1) : null);
