// Temporary passwords an admin reads out or copies to a new person. No look-alike
// characters (no 0/O, 1/l/I, and no uppercase to mis-hear), grouped in fours so it
// can be read aloud and typed back without transcription mistakes.
export const TEMP_PASSWORD_CHARS = "abcdefghjkmnpqrstuvwxyz23456789";

export function generateTempPassword(random: (n: number) => Uint32Array = (n) => crypto.getRandomValues(new Uint32Array(n))): string {
  const chars = Array.from(random(12), (x) => TEMP_PASSWORD_CHARS[x % TEMP_PASSWORD_CHARS.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}
