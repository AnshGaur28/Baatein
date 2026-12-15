export const Logo = ({ name = 'Chatapp', compact = false }) => (
  <span className="inline-flex items-center gap-2">
    <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
      <path
        fill="var(--pine)"
        d="M9 3h14a6 6 0 0 1 6 6v9a6 6 0 0 1-6 6h-7l-7 5.5V24a6 6 0 0 1-6-6V9a6 6 0 0 1 6-6Z"
      />
      <circle cx="11" cy="13.5" r="2.6" fill="var(--on-pine)" />
      <circle cx="21" cy="13.5" r="2.6" fill="var(--lamp)" />
    </svg>
    <span className={`font-display text-lg font-bold tracking-tight ${compact ? 'hidden sm:inline' : ''}`}>{name}</span>
  </span>
);
