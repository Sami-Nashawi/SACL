// One place for how distances are written, so every screen says them the same way.
export const fmtLength = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);
export const fmtDistance = (m: number) => (m < 10 ? m.toFixed(1) : m.toFixed(0));
