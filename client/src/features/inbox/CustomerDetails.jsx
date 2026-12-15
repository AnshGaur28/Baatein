import { Link } from 'react-router-dom';
import { useConversationList } from './ConversationList';
import { Avatar, Status } from '../../components/ui';
import { formatDate, formatMoment, plural } from '../../lib/format';

export function CustomerDetails({ conversation, online }) {
  const { customer, rating, website, page, device } = conversation;
  const history = useConversationList({ view: 'all', customerId: customer.id });
  const others = (history.data?.pages[0].items ?? []).filter((item) => item.id !== conversation.id);

  const facts = [
    ['Email', customer.email && (
      <>
        <a href={`mailto:${customer.email}`} className="break-all underline underline-offset-2">
          {customer.email}
        </a>
        {!customer.emailVerified && <span className="block text-muted">Not confirmed</span>}
      </>
    )],
    ['Phone', customer.mobile && (
      <a href={`tel:${customer.mobile}`} className="underline underline-offset-2">
        {customer.mobile}
      </a>
    )],
    ['Website', website?.name],
    ['Wrote from', page && (
      <a href={page.url} target="_blank" rel="noopener noreferrer" className="break-words underline underline-offset-2">
        {page.title || page.url}
      </a>
    )],
    ['Device', device],
    [website ? 'First chat' : 'Customer since', formatDate(customer.createdAt)],
    ['Last seen', !online && customer.lastSeenAt && formatMoment(customer.lastSeenAt)],
    ['Conversation started', formatMoment(conversation.createdAt)],
  ].filter(([, value]) => value);

  return (
    <>
      <div className="flex items-center gap-3">
        <Avatar user={customer} size="size-12 text-base" online={online} />
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{customer.name}</h2>
          <p className="text-sm text-muted">{online ? 'Online now' : 'Offline'}</p>
        </div>
      </div>
      <dl className="mt-5 grid gap-3 text-sm">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-0.5">{value}</dd>
          </div>
        ))}
        {rating && (
          <div>
            <dt className="text-xs text-muted">Rating</dt>
            <dd className="mt-0.5">
              {rating.score} out of 5{rating.comment && <q className="mt-1 block">{rating.comment}</q>}
            </dd>
          </div>
        )}
      </dl>
      {others.length > 0 && (
        <>
          <h3 className="mt-6 text-sm font-semibold">{plural(others.length, 'other conversation')}</h3>
          <ul className="mt-1.5 -mx-2">
            {others.slice(0, 8).map((item) => (
              <li key={item.id}>
                <Link to={`/inbox/${item.id}`} className="block rounded-lg px-2 py-1.5 hover:bg-raised">
                  <span className="block truncate text-sm">{item.subject}</span>
                  <Status value={item.status} />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
