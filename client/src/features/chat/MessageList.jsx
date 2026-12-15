import { useRef, useState } from 'react';
import { ArrowDown, CircleAlert } from 'lucide-react';
import { FileAttachment } from './FileAttachment';
import { useOutbox, useRealtime } from './RealtimeContext';
import { useTypingPeople } from './useTyping';
import { isStaff } from '../auth/AuthContext';
import { Avatar, Button, Loading, LoadError } from '../../components/ui';
import { formatDay, formatMoment, formatSize, formatTime } from '../../lib/format';

const GROUP_MS = 5 * 60_000;

// Messages of one person within a few minutes are shown as one block.
const continues = (previous, message) =>
  previous &&
  previous.kind !== 'event' &&
  (previous.kind === 'note') === (message.kind === 'note') &&
  previous.sender.id === message.sender.id &&
  new Date(message.createdAt) - new Date(previous.createdAt) < GROUP_MS;

export function MessageList({ conversation, query, viewer }) {
  const scroller = useRef(null);
  const [scrolledUp, setScrolledUp] = useState(false);
  const pending = useOutbox().filter((entry) => entry.conversationId === conversation.id);
  const typing = useTypingPeople(conversation.id);

  if (query.isPending) return <Loading className="flex-1" label="Loading messages" />;
  if (query.error && !query.data) return <LoadError className="m-auto" error={query.error} onRetry={query.refetch} />;

  const messages = query.data;
  // An answer can arrive as an event before the confirmation does.
  const arrived = new Set(messages.map((message) => message.clientId));
  const sending = pending.filter((entry) => !arrived.has(entry.clientId));
  const sides = isStaff(viewer) ? isStaff : (person) => person.id === viewer.id;
  const lastOwn = messages.findLast((message) => message.sender.id === viewer.id && isReply(message));
  const readAt = isStaff(viewer) ? conversation.customerReadAt : conversation.staffReadAt;

  // The list is laid out from the bottom, so it starts at the newest message
  // and does not jump when older ones are added.
  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scroller}
        tabIndex={0}
        aria-label="Messages"
        role="region"
        onScroll={(event) => setScrolledUp(event.currentTarget.scrollTop < -240)}
        className="flex h-full flex-col-reverse overflow-y-auto overscroll-contain px-4 sm:px-6"
      >
        <div className="mx-auto w-full max-w-3xl py-5">
          {query.hasNextPage && (
            <div className="mb-4 text-center">
              <Button variant="secondary" busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
                Show earlier messages
              </Button>
            </div>
          )}
          <div role="log" aria-live="polite">
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const newDay = !previous || formatDay(previous.createdAt) !== formatDay(message.createdAt);
              return (
                <div key={message.id}>
                  {newDay && <DayLine date={message.createdAt} />}
                  {message.kind === 'event' ? (
                    <p className="my-4 text-center text-xs text-muted">
                      {message.body} · {formatTime(message.createdAt)}
                    </p>
                  ) : (
                    <Message
                      message={message}
                      own={sides(message.sender)}
                      name={message.sender.id === viewer.id ? 'You' : message.sender.name}
                      first={newDay || !continues(previous, message)}
                      receipt={message === lastOwn && sending.length === 0 && receiptOf(message, readAt)}
                    />
                  )}
                </div>
              );
            })}
            {sending.map((entry) => (
              <Pending key={entry.clientId} entry={entry} />
            ))}
          </div>
          <p aria-live="polite" className="h-5 pt-2 text-xs text-muted">
            {typing.length > 0 && `${typing.join(' and ')} ${typing.length === 1 ? 'is' : 'are'} typing…`}
          </p>
        </div>
      </div>
      {scrolledUp && (
        <Button
          variant="secondary"
          className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full shadow-md"
          onClick={() => scroller.current.scrollTo({ top: 0, behavior: 'smooth' })}
        >
          <ArrowDown className="size-4" aria-hidden />
          Latest messages
        </Button>
      )}
    </div>
  );
}

const isReply = (message) => message.kind === 'text' || message.kind === 'file';
const receiptOf = (message, readAt) =>
  readAt && new Date(readAt) >= new Date(message.createdAt) ? 'Read' : 'Sent';

const DayLine = ({ date }) => (
  <div className="my-5 flex items-center gap-3 text-xs font-medium text-muted">
    <span className="h-px flex-1 bg-line" />
    {formatDay(date)}
    <span className="h-px flex-1 bg-line" />
  </div>
);

const bubble = {
  own: 'bg-pine text-on-pine rounded-br-sm',
  other: 'bg-surface border border-line rounded-bl-sm',
  note: 'bg-note text-note-ink border border-note-line',
};

function Message({ message, own, name, first, receipt }) {
  const style = message.kind === 'note' ? 'note' : own ? 'own' : 'other';
  return (
    <article className={`flex gap-2.5 ${own ? 'flex-row-reverse' : ''} ${first ? 'mt-4' : 'mt-1'}`}>
      <span className="w-8 shrink-0">{first && <Avatar user={message.sender} size="size-8 text-xs" />}</span>
      <div className={`flex max-w-[82%] min-w-0 flex-col sm:max-w-[72%] ${own ? 'items-end' : 'items-start'}`}>
        {first && (
          <p className="mb-1 text-xs text-muted">
            <span className="font-semibold text-ink">{name}</span>{' '}
            {message.kind === 'note' && 'left a note for the team '}
            <time dateTime={message.createdAt} title={formatMoment(message.createdAt)}>
              {formatTime(message.createdAt)}
            </time>
          </p>
        )}
        {message.file ? (
          <FileAttachment file={message.file} />
        ) : (
          <div className={`max-w-full rounded-2xl px-3.5 py-2 text-[0.9375rem] leading-relaxed ${bubble[style]}`}>
            <MessageText text={message.body} />
          </div>
        )}
        {receipt && <p className="mt-1 text-xs text-muted">{receipt}</p>}
      </div>
    </article>
  );
}

function Pending({ entry }) {
  const { outbox } = useRealtime();
  const style = entry.kind === 'note' ? 'note' : 'own';
  const uploading = entry.kind === 'file' && !entry.fileId && entry.status === 'sending';
  return (
    <div className="mt-1 mr-10.5 flex flex-col items-end">
      <div
        className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-[0.9375rem] leading-relaxed sm:max-w-[72%] ${bubble[style]} ${
          entry.status === 'failed' ? '' : 'opacity-70'
        }`}
      >
        {entry.kind === 'file' ? (
          `${entry.source.name} (${formatSize(entry.source.size)})`
        ) : (
          <MessageText text={entry.body} />
        )}
      </div>
      {entry.status === 'failed' ? (
        <p role="alert" className="mt-1 flex flex-wrap items-center justify-end gap-x-2 text-xs text-danger">
          <CircleAlert className="size-3.5" aria-hidden />
          {entry.error}
          <button type="button" className="font-semibold underline" onClick={() => outbox.retry(entry.clientId)}>
            Try again
          </button>
          <button type="button" className="font-semibold underline" onClick={() => outbox.discard(entry.clientId)}>
            Delete
          </button>
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted">
          {entry.status === 'waiting' && 'Will be sent when you are back online'}
          {uploading && `Uploading ${Math.round((entry.progress ?? 0) * 100)}%`}
          {entry.status === 'sending' && !uploading && 'Sending'}
        </p>
      )}
    </div>
  );
}

const LINK = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]'])/g;

export function MessageText({ text }) {
  return (
    <p className="break-words whitespace-pre-wrap">
      {text.split(LINK).map((part, index) =>
        index % 2 === 1 ? (
          <a key={index} href={part} target="_blank" rel="noopener noreferrer nofollow" className="underline">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </p>
  );
}
