/** The page's ornament: a keyhole in a fine ring. Takes its colour from the text. */
export function Keyhole({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" className={className} aria-hidden>
      <circle cx="32" cy="32" r="30" stroke="currentColor" />
      <circle cx="32" cy="32" r="26.5" stroke="currentColor" strokeOpacity="0.45" />
      <path d="M32 18a8 8 0 0 0-4.2 14.8L24.5 46h15l-3.3-13.2A8 8 0 0 0 32 18Z" fill="currentColor" />
    </svg>
  );
}
