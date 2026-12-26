// One place for how numbers and distances are written, so every screen says them the same way.
// Counts always carry thousands separators: 5,474 lines, never 5474.
const countFmt = new Intl.NumberFormat("en-US");
export const fmtCount = (n: number) => countFmt.format(n);
export const fmtLength = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);
// Guidance distance WITH its unit: metres under 1 km (one decimal under 10 m), km above,
// so a far-away position reads "51.2 km", never "51174 m".
export const fmtDistance = (m: number) =>
  m >= 1000 ? `${(m / 1000).toFixed(1)} km` : m < 10 ? `${m.toFixed(1)} m` : `${Math.round(m)} m`;
