import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Popover, PopoverButton, PopoverPanel } from '@headlessui/react';
import { ArrowRightLeft, Bell, BellRing, MessageSquare, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { desktopState, turnOffDesktop, turnOnDesktop } from './desktop';
import { homeOf, useAuth } from '../auth/AuthContext';
import { Empty, Loading, LoadError } from '../../components/ui';
import { api } from '../../lib/api';
import { formatWhen } from '../../lib/format';

const ICONS = { message: MessageSquare, transfer: ArrowRightLeft, rating: Star };

export function NotificationBell() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['notifications'], queryFn: () => api.get('/notifications') });
  const markRead = useMutation({
    mutationFn: () => api.post('/notifications/read'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const unread = query.data?.unread ?? 0;

  return (
    <Popover>
      <PopoverButton
        title="Notifications"
        onClick={() => unread > 0 && markRead.mutate()}
        className="relative grid size-10 place-items-center rounded-lg text-muted hover:bg-pine-soft hover:text-ink"
      >
        <Bell className="size-5" aria-hidden />
        <span className="sr-only">Notifications{unread > 0 && `, ${unread} new`}</span>
        {unread > 0 && (
          <span aria-hidden className="absolute top-1 right-1 size-3 rounded-full border-2 border-surface bg-lamp" />
        )}
      </PopoverButton>
      <PopoverPanel
        anchor={{ to: 'bottom end', gap: 8, padding: 12 }}
        className="z-30 w-92 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-surface shadow-xl"
      >
        {({ close }) => (
          <>
            <h2 className="px-4 pt-4 pb-2 text-lg font-semibold">Notifications</h2>
            {query.isPending && <Loading className="py-10" />}
            {query.error && <LoadError className="py-8" error={query.error} onRetry={query.refetch} />}
            {query.data?.items.length === 0 && (
              <Empty title="Nothing yet" className="py-8">
                You will hear about messages you missed here.
              </Empty>
            )}
            <ul className="max-h-96 overflow-y-auto px-2">
              {query.data?.items.map((item) => {
                const Icon = ICONS[item.type] ?? Bell;
                return (
                  <li key={item.id}>
                    <Link
                      to={`${homeOf(user)}/${item.conversationId}`}
                      onClick={() => close()}
                      className="flex gap-3 rounded-xl px-2 py-2.5 hover:bg-raised"
                    >
                      <Icon className="mt-0.5 size-4 shrink-0 text-muted" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="flex gap-2 text-sm">
                          <span className="min-w-0 flex-1 font-semibold">
                            {item.title}
                            {item.count > 1 && <span className="font-normal text-muted"> · {item.count} messages</span>}
                          </span>
                          <span className="text-xs text-muted">{formatWhen(item.at)}</span>
                        </span>
                        {item.body && <span className="block truncate text-sm text-muted">{item.body}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <DesktopSwitch />
          </>
        )}
      </PopoverPanel>
    </Popover>
  );
}

const EXPLANATION = {
  on: 'You get a notification when this tab is in the background.',
  off: 'Get notified when this tab is in the background.',
  blocked: 'Your browser blocks notifications for this site. Allow them in its settings.',
  unsupported: 'This browser cannot show notifications.',
};

export function DesktopSwitch() {
  const [state, setState] = useState(desktopState);
  const canChange = state === 'on' || state === 'off';
  return (
    <div className="mt-2 flex items-center gap-3 border-t border-line px-4 py-3 text-sm">
      <BellRing className="size-4 shrink-0 text-muted" aria-hidden />
      <p className="flex-1 text-muted">{EXPLANATION[state]}</p>
      {canChange && (
        <button
          type="button"
          className="min-h-9 rounded-lg px-2 font-semibold text-pine hover:bg-pine-soft"
          onClick={async () => setState(state === 'on' ? turnOffDesktop() : await turnOnDesktop())}
        >
          {state === 'on' ? 'Turn off' : 'Turn on'}
        </button>
      )}
    </div>
  );
}
