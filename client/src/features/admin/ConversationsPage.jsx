import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from './AdminLayout';
import { useConversationList } from '../inbox/ConversationList';
import { WebsiteFilter } from '../inbox/WebsiteFilter';
import { Button, Card, Empty, inputClass, Loading, LoadError, Status } from '../../components/ui';
import { formatMoment } from '../../lib/format';
import { useDebounced, usePageTitle } from '../../lib/hooks';

const VIEWS = { all: 'All', queue: 'Waiting', mine: 'With me', team: 'With the others', resolved: 'Resolved' };

export function ConversationsPage() {
  usePageTitle('All conversations');
  const [view, setView] = useState('all');
  const [typed, setTyped] = useState('');
  const [websiteId, setWebsiteId] = useState('');
  const query = useConversationList({ view, search: useDebounced(typed.trim()), websiteId });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <>
      <PageHeader title="Conversations">
        <div className="flex gap-2 max-sm:w-full max-sm:flex-wrap">
          <input
            type="search"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Search name, email or subject"
            aria-label="Search conversations"
            className={`${inputClass} sm:w-64`}
          />
          <select
            value={view}
            onChange={(event) => setView(event.target.value)}
            aria-label="Show"
            className={`${inputClass} w-auto!`}
          >
            {Object.entries(VIEWS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <WebsiteFilter value={websiteId} onChange={setWebsiteId} className="w-auto! max-w-48" />
        </div>
      </PageHeader>
      <Card className={`overflow-x-auto ${query.isPlaceholderData ? 'opacity-60' : ''}`}>
        {query.isPending && <Loading />}
        {query.error && !query.data && <LoadError error={query.error} onRetry={query.refetch} />}
        {query.data && items.length === 0 && <Empty title="No conversations found" />}
        {items.length > 0 && (
          <table className="w-full min-w-180 text-left text-sm">
            <thead className="text-muted">
              <tr>
                {['Subject', 'Customer', 'Website', 'Status', 'With', 'Rating', 'Last message'].map((heading) => (
                  <th key={heading} className="px-4 py-3 font-medium">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((conversation) => (
                <tr key={conversation.id} className="border-t border-line hover:bg-raised">
                  <td className="max-w-72 px-4 py-3">
                    <Link
                      to={`/inbox/${conversation.id}`}
                      className="block truncate font-semibold underline-offset-3 hover:underline"
                    >
                      {conversation.subject}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{conversation.customer.name}</td>
                  <td className="px-4 py-3">{conversation.website?.name ?? '–'}</td>
                  <td className="px-4 py-3">
                    <Status value={conversation.status} />
                  </td>
                  <td className="px-4 py-3">{conversation.assignee?.name ?? '–'}</td>
                  <td className="px-4 py-3 tabular-nums">{conversation.rating ? `${conversation.rating.score} / 5` : '–'}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted">{formatMoment(conversation.lastMessageAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
      {query.hasNextPage && (
        <div className="mt-4 text-center">
          <Button variant="secondary" busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
}
