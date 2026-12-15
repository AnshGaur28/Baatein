import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Logo } from '../../components/Logo';
import { ThemeToggle } from '../../components/ThemeToggle';
import { api } from '../../lib/api';
import { usePageTitle } from '../../lib/hooks';

export const usePublicConfig = () =>
  useQuery({ queryKey: ['public-config'], queryFn: () => api.get('/public/config'), staleTime: 60_000 });

export function AuthLayout({ title, intro, children, footer }) {
  const { data: config } = usePublicConfig();
  usePageTitle(`${title} · ${config?.companyName ?? 'Chatapp'}`);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between px-5 py-4 sm:px-8">
        <Link to="/" aria-label="Home">
          <Logo name={config?.companyName} />
        </Link>
        <ThemeToggle />
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-5 pt-4 pb-16">
        <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
        {intro && <p className="mt-2 text-muted">{intro}</p>}
        <div className="mt-7">{children}</div>
        {footer && <p className="mt-6 text-sm text-muted">{footer}</p>}
      </main>
      <p className="px-5 pb-6 text-center text-sm text-muted">
        <Link to="/privacy" className="underline-offset-3 hover:underline">
          Privacy policy
        </Link>
      </p>
    </div>
  );
}

export const textLink = 'font-semibold text-pine underline underline-offset-3';
