// The SACL mark: the letter S drawn as an amber cable, with the blue GPS dot at its end.
export default function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#16211b" />
      <path d="M44 14 C30 8 16 16 18 26 C20 36 44 34 46 43 C48 53 32 59 19 52" fill="none" stroke="#ffb020" strokeWidth="6" strokeLinecap="round" />
      <circle cx="44" cy="14" r="6" fill="#2f9bff" stroke="#fff" strokeWidth="3" />
    </svg>
  );
}
