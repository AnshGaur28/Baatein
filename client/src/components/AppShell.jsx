import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { LogOut, UserRound } from 'lucide-react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Logo } from './Logo';
import { ThemeToggle } from './ThemeToggle';
import { showError } from './toast';
import { Avatar } from './ui';
import { homeOf, isStaff, useAuth } from '../features/auth/AuthContext';
import { usePublicConfig } from '../features/auth/AuthLayout';
import { ConnectionBanner } from '../features/chat/ConnectionBanner';
import { RealtimeProvider } from '../features/chat/RealtimeContext';
import { NotificationBell } from '../features/notifications/NotificationBell';

const navClass = ({ isActive }) =>
  `flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold ${
    isActive ? 'bg-pine-soft text-ink' : 'text-muted hover:text-ink'
  }`;

export function AppShell() {
  const { user } = useAuth();
  const { data: config } = usePublicConfig();
  return (
    <RealtimeProvider>
      <div className="flex h-dvh flex-col">
        <header className="flex items-center gap-1 border-b border-line bg-surface px-3 py-2 sm:px-5">
          <Link to={homeOf(user)} aria-label="Start page" className="mr-2 sm:mr-4">
            <Logo name={config?.companyName} compact />
          </Link>
          {isStaff(user) && (
            <nav aria-label="Main" className="flex gap-1">
              <NavLink to="/inbox" className={navClass}>
                Inbox
              </NavLink>
              {user.role === 'admin' && (
                <NavLink to="/admin" className={navClass}>
                  Admin
                </NavLink>
              )}
            </nav>
          )}
          <div className="ml-auto flex items-center gap-1">
            <NotificationBell />
            <ThemeToggle />
            <AccountMenu />
          </div>
        </header>
        <ConnectionBanner />
        <Outlet />
      </div>
    </RealtimeProvider>
  );
}

function AccountMenu() {
  const { user, signOut } = useAuth();
  const item = 'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium data-focus:bg-pine-soft';
  return (
    <Menu>
      <MenuButton aria-label="Your account" className="ml-1 rounded-full">
        <Avatar user={user} />
      </MenuButton>
      <MenuItems
        anchor={{ to: 'bottom end', gap: 8, padding: 12 }}
        className="z-30 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-xl"
      >
        <div className="px-3 py-2">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="truncate text-sm text-muted">{user.email ?? user.username}</p>
        </div>
        <MenuItem>
          <Link to="/account" className={item}>
            <UserRound className="size-4" aria-hidden />
            Your account
          </Link>
        </MenuItem>
        <MenuItem>
          <button type="button" onClick={() => signOut().catch(showError)} className={item}>
            <LogOut className="size-4" aria-hidden />
            Sign out
          </button>
        </MenuItem>
      </MenuItems>
    </Menu>
  );
}
