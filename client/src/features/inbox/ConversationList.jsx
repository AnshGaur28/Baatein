import { useState } from 'react';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { WebsiteFilter } from './WebsiteFilter';
import { Avatar, Button, Empty, inputClass, Loading, LoadError, Status, UnreadBadge } from '../../components/ui';
import { api } from '../../lib/api';
import { formatWhen } from '../../lib/format';
import { useDebounced } from '../../lib/hooks';

const VIEWS = [
  { id: 'queue', label: 'Queue', empty: 'Nobody is waiting', hint: 'New conversations appear here by themselves.' },
  { id: 'mine', label: 'Mine', empty: 'Nothing assigned to you', hint: 'Answer somebody in the queue to take it.' },
  { id: 'team', label: 'Team', empty: 'Your colleagues have nothing open' },
  { id: 'resolved', label: 'Resolved', empty: 'Nothing resolved yet' },
];

export function useConversationList({ view, search, customerId, websiteId }) {
  return useInfiniteQuery({
    queryKey: ['conversations', view, search, customerId, websiteId],
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ view });
      if (search) query.set('search', search);
      if (customerId) query.set('customerId', customerId);
      if (websiteId) query.set('websiteId', websiteId);
      if (pageParam) query.set('cursor', pageParam);
      return api.get(`/conversations?${query}`, { signal });
    },
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}

export function ConversationList({ view, onView, websiteId, onWebsite, counts, hidden }) {
  const [typed, setTyped] = useState('');
  const search = useDebounced(typed.trim());
  // A search looks everywhere, not only in the chosen view.
  const query = useConversationList({ view: search ? 'all' : view, search, websiteId });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const current = VIEWS.find((item) => item.id === view);

  return (
    <section
      aria-label="Conversations"
      className={`min-h-0 w-full flex-col border-r border-line bg-surface md:flex md:w-80 lg:w-92 ${hidden ? 'hidden' : 'flex'}`}
    >
      <div className="relative px-3 pt-3">
        <Search className="absolute top-1/2 left-6 mt-1.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input
          type="search"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder="Search name, email or subject"
          aria-label="Search conversations"
          className={`${inputClass} pl-9`}
        />
      </div>
      <WebsiteFilter value={websiteId} onChange={onWebsite} className="mx-3 mt-2 w-auto!" />
      <div className="flex border-b border-line px-2 pt-1" role="group" aria-label="Show">
        {VIEWS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-pressed={!search && view === id}
            onClick={() => {
              setTyped('');
              onView(id);
            }}
            className={`-mb-px flex min-h-11 flex-1 items-center justify-center gap-1.5 border-b-2 px-1 text-sm font-semibold whitespace-nowrap ${
              !search && view === id ? 'border-pine text-ink' : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {label}
            {counts?.[id] > 0 && (
              <span
                className={`rounded-full px-1.5 text-xs leading-5 ${
                  id === 'queue' ? 'bg-lamp text-on-lamp' : 'bg-pine-soft text-ink'
                }`}
              >
                {counts[id]}
              </span>
            )}
          </button>
        ))}
      </div>
      <div className={`min-h-0 flex-1 overflow-y-auto ${query.isPlaceholderData ? 'opacity-60' : ''}`}>
        {query.isPending && <Loading />}
        {query.error && !query.data && <LoadError error={query.error} onRetry={query.refetch} />}
        {query.data && items.length === 0 && (
          <Empty title={search ? `Nothing found for “${search}”` : current.empty}>{!search && current.hint}</Empty>
        )}
        <ul>
          {items.map((conversation) => (
            <li key={conversation.id}>
              <Row conversation={conversation} showStatus={Boolean(search)} />
            </li>
          ))}
        </ul>
        {query.hasNextPage && (
          <div className="p-3 text-center">
            <Button variant="quiet" busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
              Show more
            </Button>
          </div>
        )}
      </div>
    </section>
  );
}

function Row({ conversation, showStatus }) {
  const { customer, lastMessage, unread, assignee, status, website } = conversation;
  return (
    <NavLink
      to={`/inbox/${conversation.id}`}
      className={({ isActive }) =>
        `flex gap-3 border-b border-line px-4 py-3 ${isActive ? 'bg-pine-soft' : 'hover:bg-raised'}`
      }
    >
      <Avatar user={customer} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-semibold">{customer.name}</span>
          <time dateTime={conversation.lastMessageAt} className="text-xs text-muted">
            {formatWhen(conversation.lastMessageAt)}
          </time>
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          <span className={`min-w-0 flex-1 truncate text-sm ${unread ? 'text-ink' : 'text-muted'}`}>
            {lastMessage && lastMessage.senderRole !== 'customer' && 'Team: '}
            {lastMessage?.body ?? conversation.subject}
          </span>
          <UnreadBadge count={unread} />
        </span>
        {(showStatus || assignee || website) && (
          <span className="mt-1 flex items-center gap-3">
            {showStatus && <Status value={status} />}
            {website && <span className="truncate text-xs text-muted">{website.name}</span>}
            {assignee && <span className="truncate text-xs text-muted">with {assignee.name}</span>}
          </span>
        )}
      </span>
    </NavLink>
  );
}
