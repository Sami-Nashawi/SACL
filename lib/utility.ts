// Clean utility categories. Drawings name kinds in drawing-speak ("ET etisalat DUCT",
// "ST 16m Ex. 2x600 HPS", "EL-SE Existing_132kV_UGL"); on site the engineer wants
// "Etisalat", "Street Light", "Electrical". Saved layouts keep their raw layer names in
// the database — this mapping is applied when lines are shown/grouped, so existing
// layouts get clean names with no re-upload. Anything unrecognised keeps its original
// name (never hidden under a generic "Other"), coloured grey.
export type UtilityCategory = { name: string; color: string };

export const UTILITY_CATEGORIES: UtilityCategory[] = [
  { name: "Electrical", color: "#e53935" },       // red
  { name: "Street Light", color: "#fb8c00" },     // orange
  { name: "Etisalat", color: "#8e44ad" },         // purple (ET / ETC)
  { name: "DU", color: "#d81b60" },               // magenta, distinct from Etisalat
  { name: "Telephone", color: "#7e57c2" },        // violet
  { name: "Water", color: "#1e88e5" },            // blue
  { name: "Irrigation", color: "#2e9e4f" },       // green
  { name: "Sewerage", color: "#8d6e63" },         // brown
  { name: "Storm Water", color: "#00acc1" },      // teal/cyan
  { name: "Gas", color: "#f9a825" },              // yellow
  { name: "District Cooling", color: "#26c6da" }, // cyan
  { name: "Traffic", color: "#3949ab" },          // indigo
];
const byName = new Map(UTILITY_CATEGORIES.map((c) => [c.name, c]));
export const categoryColor = (name: string) => byName.get(name)?.color ?? null;
export const categoryOrder = (name: string) => {
  const i = UTILITY_CATEGORIES.findIndex((c) => c.name === name);
  return i < 0 ? UTILITY_CATEGORIES.length : i;
};
export const OTHER_COLOR = "#546e7a"; // grey for unrecognised kinds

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

// Keyword rules for layers without a telling prefix — and for AN-GS, a mixed
// existing-utilities source whose layers must be read by keyword, never by its prefix
// (AN-GS is not all gas). Short codes match whole tokens only ("tel" in HOTEL and
// "lv" in VALVE do not count); long compounds match as substrings because drawings
// glue them together (ELECTRICCABLEMARKER, TELEPHONEOVERHEADLINE, GASPIPE).
function byKeyword(raw: string): UtilityCategory | null {
  const t = tokens(raw), has = (...ws: string[]) => ws.some((w) => t.includes(w));
  const joined = t.join(" "), squashed = t.join("");
  if (squashed.includes("STREETLIGHT") || joined.includes("STREET LIGHT") || has("LIGHTING", "LTG")) return cat("Street Light");
  if (squashed.includes("ETISALAT") || has("ETC")) return cat("Etisalat");
  if (has("DU")) return cat("DU");
  // Storm before water, so "STORM WATER" / "SURFACE WATER" are never potable water.
  if (has("SWD", "SSD", "STORM", "DRAIN", "DRAINAGE", "GULLY", "SOAKAWAY") || joined.includes("SURFACE WATER")) return cat("Storm Water");
  if (has("SEW", "SEWER", "SEWERAGE", "FOUL") || squashed.includes("SEPTIC")) return cat("Sewerage");
  if (has("IRR", "IRRIGATION", "TSE")) return cat("Irrigation");
  if (has("GS", "GAS", "LPG", "SNG") || squashed.includes("GASPIPE") || (has("FUEL", "FULE") && has("PIPE", "JET", "LINE"))) return cat("Gas"); // "Fule" as spelled in the drawing
  if (squashed.includes("ELECTRIC") || squashed.includes("POWERLINE") || squashed.includes("TRANSMISSION") ||
      has("EL", "ELEC", "PWR", "POWER", "PYLON", "SUBSTATION", "FEEDER", "OHL", "UGL", "LV", "MV", "HV", "DEWA", "SEWA", "FEWA", "TRANSCO") ||
      t.some((w) => /^\d+KV$/.test(w) || w === "KV")) return cat("Electrical");
  if (squashed.includes("TELEPHONE") || has("TEL", "TELECOM", "FIBER", "FIBRE", "FIB", "COMM", "ELV")) return cat("Telephone");
  if (joined.includes("DISTRICT COOLING") || has("COOLING", "CHW", "TABREED", "EMPOWER")) return cat("District Cooling");
  if (has("TRAFFIC", "SIGNAL", "ITS")) return cat("Traffic");
  if (has("WA", "PW", "WATER", "WTR", "POTABLE")) return cat("Water");
  return null;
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
    return byKeyword(rest.join(" "));
  }
  const prefix = PREFIX[t[0]];
  if (prefix) return cat(prefix);
  return byKeyword(raw);
}

// What a kind is called on screen: its clean category, or its original name when
// unrecognised (so nothing is hidden), or "Other" for a blank layer.
export function displayLayerName(rawLayer: string): string {
  return utilityCategory(rawLayer)?.name ?? ((rawLayer ?? "").trim() || "Other");
}

// A line's display name. Auto-named lines carry the raw kind ("ET etisalat DUCT 12");
// those become "Etisalat 12". A name the admin renamed by hand does not match the auto
// pattern and is shown exactly as saved.
export function displayLineName(name: string, rawLayer: string): string {
  const category = utilityCategory(rawLayer);
  const layer = (rawLayer ?? "").trim();
  if (!category || !layer || category.name === layer) return name;
  if (name === layer) return category.name;
  const m = name.startsWith(layer) ? name.slice(layer.length).match(/^\s*-?\s*(?:part\s*)?(\d+)$/i) : null;
  return m ? `${category.name} ${m[1]}` : name;
}

// Admin-chosen colours are stored with a "!" marker ("!#123456") so they can be told
// apart from the colour the uploader guessed and saved on every line. A marked colour
// wins over the category's standard colour; an unmarked saved colour does not (that is
// what lets existing layouts pick up the standard category colours with no re-upload).
export const ADMIN_COLOR = /^!#[0-9a-fA-F]{6}$/;
export const adminColorOf = (color: string) => (ADMIN_COLOR.test(color ?? "") ? color.slice(1) : null);
