import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, SendHorizontal, Star } from 'lucide-react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { usePublicConfig } from '../auth/AuthLayout';
import { conversationKey } from '../chat/cache';
import { Composer } from '../chat/Composer';
import { MessageList } from '../chat/MessageList';
import { useRealtime } from '../chat/RealtimeContext';
import { useConversation } from '../chat/useConversation';
import { showError, showToast } from '../../components/toast';
import { Avatar, Button, ButtonLink, FormError, inputClass, Loading, LoadError, Status, UnreadBadge } from '../../components/ui';
import { api } from '../../lib/api';
import { formatWhen } from '../../lib/format';
import { usePageTitle } from '../../lib/hooks';
import { DRAFT, session } from '../../lib/storage';

export function ChatPage() {
  const { id } = useParams();
  return (
    <div className={`flex min-h-0 flex-1 flex-col md:flex-row ${id ? '' : 'max-md:overflow-y-auto'}`}>
      <ConversationNav hidden={Boolean(id)} />
      <main
        className={`flex min-w-0 flex-col md:min-h-0 md:flex-1 ${id ? 'min-h-0 flex-1' : 'max-md:order-first max-md:shrink-0'}`}
      >
        {id ? <Conversation key={id} id={id} /> : <NewConversation />}
      </main>
    </div>
  );
}

export const useOwnConversations = () =>
  useInfiniteQuery({
    queryKey: ['conversations', 'own'],
    queryFn: ({ pageParam }) => api.get(`/conversations${pageParam ? `?cursor=${pageParam}` : ''}`),
    initialPageParam: null,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });

export function ConversationNav({ hidden }) {
  const query = useOwnConversations();
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  if (!query.isPending && !query.error && items.length === 0) return null;
  return (
    <nav
      aria-label="Your conversations"
      className={`w-full flex-col border-line bg-surface max-md:flex-1 max-md:border-t md:flex md:w-80 md:border-r ${
        hidden ? 'hidden' : 'flex'
      }`}
    >
      <div className="flex items-center justify-between px-4 py-3">
        <h2 className="text-lg font-semibold">Your conversations</h2>
        <ButtonLink to="/chat" variant="quiet" className="max-md:hidden">
          <Plus className="size-4" aria-hidden />
          New
        </ButtonLink>
      </div>
      {query.isPending && <Loading />}
      {query.error && <LoadError error={query.error} onRetry={query.refetch} />}
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {items.map((conversation) => (
          <li key={conversation.id}>
            <NavLink
              to={`/chat/${conversation.id}`}
              className={({ isActive }) =>
                `block rounded-xl px-3 py-2.5 ${isActive ? 'bg-pine-soft' : 'hover:bg-raised'}`
              }
            >
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{conversation.subject}</span>
                <span className="text-xs text-muted">{formatWhen(conversation.lastMessageAt)}</span>
              </span>
              <span className="mt-1 flex items-center justify-between gap-2">
                <Status value={conversation.status} />
                <UnreadBadge count={conversation.unread} />
              </span>
            </NavLink>
          </li>
        ))}
        {query.hasNextPage && (
          <li className="pt-2 text-center">
            <Button variant="quiet" busy={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
              Show older
            </Button>
          </li>
        )}
      </ul>
    </nav>
  );
}

function NewConversation() {
  const { user } = useAuth();
  const { data: config } = usePublicConfig();
  const queryClient = useQueryClient();
  usePageTitle(`New conversation · ${config?.companyName ?? 'Baatein'}`);
  return (
    <div className="flex flex-1 flex-col px-5 py-8 md:justify-center-safe md:overflow-y-auto">
      <div className="mx-auto w-full max-w-xl">
        <h1 className="text-3xl font-bold tracking-tight">Hi {user.name.split(' ')[0]}, what do you need help with?</h1>
        {config && <p className="mt-2 text-muted">{config.welcomeMessage}</p>}
        <FirstMessage
          teamOnline={config?.teamOnline}
          start={(message) => api.post('/conversations', message)}
          onStarted={() => queryClient.invalidateQueries({ queryKey: ['conversations'] })}
        />
      </div>
    </div>
  );
}

// Starts a conversation and goes there.
export function FirstMessage({ start, onStarted, teamOnline }) {
  const navigate = useNavigate();
  const [body, setBody] = useState(() => session.get(DRAFT) ?? '');
  // Kept between attempts, so a lost answer does not open a second conversation.
  const [clientId] = useState(() => crypto.randomUUID());

  const send = useMutation({
    mutationFn: () => start({ body, clientId }),
    onSuccess: (conversation) => {
      session.set(DRAFT, null);
      navigate(`/chat/${conversation.id}`);
      onStarted();
    },
  });
  const submit = (event) => {
    event.preventDefault();
    if (body.trim() && !send.isPending) send.mutate();
  };

  return (
    <form onSubmit={submit}>
      <textarea
        autoFocus
        rows={5}
        maxLength={5000}
        value={body}
        aria-label="Your message"
        placeholder="For example: my order arrived, but one item is missing"
        onChange={(event) => {
          setBody(event.target.value);
          session.set(DRAFT, event.target.value);
        }}
        onKeyDown={(event) => event.key === 'Enter' && (event.metaKey || event.ctrlKey) && submit(event)}
        className={`mt-5 mb-3 ${inputClass} sm:text-base`}
      />
      <FormError error={send.error && { message: send.error.message }} />
      <div className="mt-3 flex items-center justify-between gap-4">
        <p className="text-sm text-muted">
          {teamOnline !== undefined &&
            (teamOnline ? 'The team is online now.' : 'Nobody is online right now. We will reply here.')}
        </p>
        <Button type="submit" busy={send.isPending} disabled={!body.trim()}>
          Send
          <SendHorizontal className="size-4" aria-hidden />
        </Button>
      </div>
    </form>
  );
}

export function Conversation({ id }) {
  const { user } = useAuth();
  const { presence } = useRealtime();
  const { conversation: query, messages } = useConversation(id);
  const conversation = query.data;
  usePageTitle(conversation ? conversation.subject : 'Conversation');

  if (query.isPending) return <Loading className="flex-1" />;
  if (!conversation) {
    return (
      <div className="m-auto text-center">
        <LoadError className="" error={query.error} onRetry={query.error.status === 404 ? undefined : query.refetch} />
        <ButtonLink to="/chat" variant="secondary" className="mt-4">
          All conversations
        </ButtonLink>
      </div>
    );
  }

  const { assignee, status } = conversation;
  const online = assignee && (presence[assignee.id] ?? conversation.otherSideOnline);
  return (
    <>
      <header className="flex items-center gap-3 border-b border-line bg-surface px-3 py-2.5 sm:px-6">
        <Link to="/chat" aria-label="All conversations" className="grid size-10 place-items-center rounded-lg md:hidden">
          <ArrowLeft className="size-5" />
        </Link>
        {assignee && <Avatar user={assignee} online={online} />}
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-semibold">{assignee?.name ?? conversation.subject}</h1>
          <p className="truncate text-sm text-muted">
            {assignee ? (online ? 'Online now' : 'Away. You will see the reply here.') : 'Waiting for someone from the team'}
          </p>
        </div>
        <Status value={status} />
      </header>
      <MessageList conversation={conversation} query={messages} viewer={user} />
      {status === 'resolved' && <Rating conversation={conversation} />}
      <Composer
        conversationId={id}
        placeholder={status === 'resolved' ? 'Something else? Writing opens the conversation again' : 'Write a message'}
      />
    </>
  );
}

function Rating({ conversation }) {
  const queryClient = useQueryClient();
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const rate = useMutation({
    mutationFn: () => api.post(`/conversations/${conversation.id}/rating`, { score, comment: comment || undefined }),
    onSuccess: ({ rating }) => {
      queryClient.setQueryData(conversationKey(conversation.id), (known) => ({ ...known, rating }));
      showToast('Thank you for the feedback');
    },
    onError: showError,
  });

  if (conversation.rating) {
    return <p className="px-4 pb-4 text-center text-sm text-muted">You rated this {conversation.rating.score} out of 5.</p>;
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        rate.mutate();
      }}
      className="mx-3 mb-3 rounded-2xl border border-line bg-raised p-4 sm:mx-auto sm:w-full sm:max-w-3xl"
    >
      <fieldset className="flex flex-wrap items-center justify-between gap-3">
        <legend className="float-left text-sm font-semibold">How did we do?</legend>
        <div className="flex">
          {[1, 2, 3, 4, 5].map((value) => (
            <label key={value} className="cursor-pointer rounded-md p-1.5 has-focus-visible:outline-2">
              <input
                type="radio"
                name="score"
                className="sr-only"
                checked={score === value}
                onChange={() => setScore(value)}
                aria-label={`${value} out of 5`}
              />
              <Star className={`size-6 ${value <= score ? 'fill-lamp text-lamp' : 'text-muted'}`} aria-hidden />
            </label>
          ))}
        </div>
      </fieldset>
      {score > 0 && (
        <div className="mt-3 flex gap-2 max-sm:flex-col">
          <input
            value={comment}
            maxLength={1000}
            onChange={(event) => setComment(event.target.value)}
            aria-label="Comment"
            placeholder="Anything we should know? (optional)"
            className={inputClass}
          />
          <Button type="submit" busy={rate.isPending}>
            Send
          </Button>
        </div>
      )}
    </form>
  );
}
