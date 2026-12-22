// Default map colours by kind of line, guessed from the layer name. The admin can change any colour.
// Names are matched from the start of a word, so "AIR VALVE" does not count as low voltage.
const starts = (words: string) => new RegExp(`(^|[^a-z])(${words})`, "i");
const KEYWORDS: [RegExp, string][] = [
  [starts("elec|dewa|sewa|fewa|transco|el([^a-z]|$)|lv([^a-z]|$)|mv([^a-z]|$)|hv([^a-z]|$)|kv|pwr|power"), "#e53935"], // power: red
  [starts("irr"), "#2e9e4f"],                                                               // irrigation: green
  [starts("pw([^a-z]|$)|wa([^a-z]|$)|water|wtr|potable"), "#1e88e5"],                                    // potable water: blue
  [starts("etc|etisalat|et([^a-z]|$)|du([^a-z]|$)|tel|fib|comm|elv([^a-z]|$)"), "#8e44ad"],                                         // telecom: purple
  [starts("sew|foul|swd|drain|storm|ssd"), "#8d6e63"],                                           // sewer and drainage: brown
  [starts("gas|lpg|sng|gs([^a-z]|$)"), "#f9a825"],                                                               // gas: yellow
  [starts("cooling|chw([^a-z]|$)|empower|tabreed|dc([^a-z]|$)"), "#00acc1"],                              // district cooling: cyan
  [starts("lighting|ltg|sl([^a-z]|$)"), "#fb8c00"],                                                      // street lighting: orange
  [starts("traffic|signal|its([^a-z]|$)"), "#3949ab"],                                                   // traffic / ITS: indigo
];
const PALETTE = ["#00acc1", "#fb8c00", "#3949ab", "#d81b60", "#546e7a", "#c0ca33", "#6d4c41", "#43a047"];

// The standard colour when the name is a known utility, or null when it is not recognised.
export function utilityColor(layer: string): string | null {
  for (const [re, color] of KEYWORDS) if (re.test(layer)) return color;
  return null;
}

export function colorFor(layer: string, index: number): string {
  return utilityColor(layer) ?? PALETTE[index % PALETTE.length];
}
