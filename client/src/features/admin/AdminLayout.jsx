import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

const PAGES = [
  ['/admin', 'Overview'],
  ['/admin/team', 'Team'],
  ['/admin/conversations', 'Conversations'],
  ['/admin/websites', 'Websites'],
  ['/admin/settings', 'Settings'],
];

// Only for the company that runs Baatein.
const HOME_PAGES = [['/admin/companies', 'Companies']];

export function AdminLayout() {
  const { home } = useAuth().user;
  const pages = home ? [...PAGES, ...HOME_PAGES] : PAGES;
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 pt-5 pb-16 sm:px-6">
        <nav aria-label="Admin" className="-mx-4 mb-7 flex gap-5 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
          {pages.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              end
              className={({ isActive }) =>
                `-mb-px flex min-h-11 items-center border-b-2 text-sm font-semibold ${
                  isActive ? 'border-pine text-ink' : 'border-transparent text-muted hover:text-ink'
                }`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <Outlet />
      </div>
    </main>
  );
}

export const PageHeader = ({ title, children }) => (
  <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
    <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
    {children}
  </div>
);
