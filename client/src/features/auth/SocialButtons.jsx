import { usePublicConfig } from './AuthLayout';

const PROVIDERS = {
  google: {
    label: 'Continue with Google',
    icon: (
      <svg viewBox="0 0 24 24" className="size-5" aria-hidden>
        <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.5 5.5 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z" />
        <path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24Z" />
        <path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6h-4a12 12 0 0 0 0 10.8l4-3.1Z" />
        <path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9Z" />
      </svg>
    ),
  },
  x: {
    label: 'Continue with X',
    icon: (
      <svg viewBox="0 0 24 24" className="size-4.5" aria-hidden fill="currentColor">
        <path d="M18.2 2.3h3.4l-7.3 8.3L22.8 21.8h-6.7l-5.2-6.9-6 6.9H1.5l7.8-8.9L1.1 2.3H8l4.7 6.3 5.5-6.3Zm-1.2 17.5h1.9L7 4.1H5L17 19.8Z" />
      </svg>
    ),
  },
};

// Only the providers the server is set up for.
export function SocialButtons() {
  const { data: config } = usePublicConfig();
  if (!config?.socialLogins.length) return null;
  return (
    <>
      <div className="grid gap-2.5">
        {config.socialLogins.map((name) => (
          <a
            key={name}
            href={`/api/v1/auth/oauth/${name}`}
            className="flex min-h-11 items-center justify-center gap-3 rounded-lg border border-line bg-surface text-sm font-semibold transition-colors hover:bg-raised"
          >
            {PROVIDERS[name].icon}
            {PROVIDERS[name].label}
          </a>
        ))}
      </div>
      <div className="my-6 flex items-center gap-3 text-sm text-muted">
        <span className="h-px flex-1 bg-line" />
        or with your email
        <span className="h-px flex-1 bg-line" />
      </div>
    </>
  );
}
