import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react';
import { ArrowLeft, ArrowRightLeft, Check, Info, MessageSquareQuote } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CustomerDetails } from './CustomerDetails';
import { TransferDialog } from './TransferDialog';
import { useAuth } from '../auth/AuthContext';
import { applyConversation } from '../chat/cache';
import { Composer } from '../chat/Composer';
import { MessageList } from '../chat/MessageList';
import { useRealtime } from '../chat/RealtimeContext';
import { useConversation } from '../chat/useConversation';
import { showError } from '../../components/toast';
import { Avatar, Button, ButtonLink, Dialog, IconButton, Loading, LoadError, Status } from '../../components/ui';
import { api } from '../../lib/api';

export function ConversationPane({ id, onTaken }) {
  const { user } = useAuth();
  const { presence } = useRealtime();
  const queryClient = useQueryClient();
  const { conversation: query, messages } = useConversation(id);
  const [dialog, setDialog] = useState(null);
  const conversation = query.data;

  const action = useMutation({
    mutationFn: (name) => api.post(`/conversations/${id}/${name}`),
    onSuccess: (updated) => applyConversation(queryClient, updated),
    onError: showError,
  });
  // It leaves the queue when somebody takes it, by button or by answering.
  const isMine = conversation && conversation.status === 'assigned' && conversation.assignee.id === user.id;
  const wasMine = useRef(undefined);
  useEffect(() => {
    if (wasMine.current === false && isMine) onTaken();
    wasMine.current = isMine;
  }, [isMine, onTaken]);

  const busy = (name) => action.isPending && action.variables === name;

  if (query.isPending) return <Loading className="flex-1" />;
  if (!conversation) {
    return (
      <div className="m-auto text-center">
        <LoadError className="" error={query.error} onRetry={query.error.status === 404 ? undefined : query.refetch} />
        <ButtonLink to="/inbox" variant="secondary" className="mt-4">
          Back to the inbox
        </ButtonLink>
      </div>
    );
  }

  const { customer, assignee, status } = conversation;
  const online = presence[customer.id] ?? conversation.otherSideOnline;
  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-3 py-2.5 sm:px-5">
          <Link to="/inbox" aria-label="Back to the inbox" className="grid size-10 place-items-center rounded-lg md:hidden">
            <ArrowLeft className="size-5" />
          </Link>
          <Avatar user={customer} online={online} />
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-semibold">{customer.name}</h1>
            <p className="flex items-center gap-2 text-sm text-muted">
              <Status value={status} />
              {assignee && status === 'assigned' && (
                <span className="truncate text-xs">with {isMine ? 'you' : assignee.name}</span>
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!isMine && status !== 'resolved' && (
              <Button busy={busy('assign')} onClick={() => action.mutate('assign')}>
                {assignee ? 'Take over' : 'Take it'}
              </Button>
            )}
            {status !== 'resolved' && (
              <>
                <Button
                  variant="secondary"
                  onClick={() => setDialog('transfer')}
                  aria-label="Pass on"
                  className="max-sm:px-2.5"
                >
                  <ArrowRightLeft className="size-4" aria-hidden />
                  <span className="max-lg:hidden">Pass on</span>
                </Button>
                <Button
                  variant="secondary"
                  busy={busy('resolve')}
                  onClick={() => action.mutate('resolve')}
                  aria-label="Resolve"
                  className="max-sm:px-2.5"
                >
                  <Check className="size-4" aria-hidden />
                  <span className="max-lg:hidden">Resolve</span>
                </Button>
              </>
            )}
            <IconButton label="Customer details" onClick={() => setDialog('customer')} className="xl:hidden">
              <Info className="size-5" />
            </IconButton>
          </div>
        </header>
        <MessageList conversation={conversation} query={messages} viewer={user} />
        <StaffComposer conversation={conversation} isMine={isMine} />
      </div>
      <aside aria-label="Customer details" className="hidden w-76 overflow-y-auto border-l border-line bg-surface p-5 xl:block">
        <CustomerDetails conversation={conversation} online={online} />
      </aside>
      <Dialog open={dialog === 'customer'} onClose={() => setDialog(null)} title="Customer details">
        <CustomerDetails conversation={conversation} online={online} />
      </Dialog>
      <TransferDialog open={dialog === 'transfer'} onClose={() => setDialog(null)} conversation={conversation} />
    </>
  );
}

const REPLY_HINT = {
  open: 'Answer to take this conversation',
  assigned: 'Write a reply',
  resolved: 'Answering opens this conversation again',
};

function StaffComposer({ conversation, isMine }) {
  const { assignee, status } = conversation;
  // A colleague is answering, so only a note makes sense until it is taken over.
  const belongsToColleague = status === 'assigned' && !isMine;
  const [chosen, setChosen] = useState('text');
  const kind = belongsToColleague ? 'note' : chosen;

  return (
    <div>
      <div className="px-3 sm:px-6">
        <div role="group" aria-label="Write" className="mx-auto flex max-w-3xl gap-1 pb-2 text-sm font-semibold">
          {[
            ['text', 'Reply'],
            ['note', 'Note for the team'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={kind === value}
              disabled={value === 'text' && belongsToColleague}
              onClick={() => setChosen(value)}
              className={`min-h-9 rounded-lg px-3 disabled:opacity-50 ${
                kind === value ? (value === 'note' ? 'bg-note text-note-ink' : 'bg-pine-soft') : 'text-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {/* The key keeps a half-written note out of the reply when a colleague
          resolves or passes on the conversation in the meantime. */}
      <Composer
        key={kind}
        conversationId={conversation.id}
        kind={kind}
        placeholder={kind === 'note' ? 'Only your team sees this' : REPLY_HINT[status]}
        notice={belongsToColleague ? `${assignee.name} is answering. Take over to reply yourself.` : null}
        SavedReplies={kind === 'text' ? SavedReplies : undefined}
      />
    </div>
  );
}

function SavedReplies({ onPick }) {
  const { data } = useQuery({ queryKey: ['settings'], queryFn: () => api.get('/settings'), staleTime: 60_000 });
  if (!data?.savedReplies.length) return null;
  return (
    <Menu>
      <MenuButton
        title="Saved replies"
        aria-label="Saved replies"
        className="grid size-10 place-items-center rounded-lg text-muted hover:bg-pine-soft hover:text-ink"
      >
        <MessageSquareQuote className="size-5" />
      </MenuButton>
      <MenuItems
        anchor={{ to: 'top start', gap: 8, padding: 8 }}
        className="z-30 max-h-80 w-80 rounded-xl border border-line bg-surface p-1.5 shadow-xl"
      >
        {data.savedReplies.map(({ title, body }) => (
          <MenuItem key={title + body}>
            <button
              type="button"
              onClick={() => onPick(body)}
              className="block w-full rounded-lg px-3 py-2 text-left data-focus:bg-pine-soft"
            >
              <span className="block truncate text-sm font-semibold">{title}</span>
              <span className="block truncate text-sm text-muted">{body}</span>
            </button>
          </MenuItem>
        ))}
      </MenuItems>
    </Menu>
  );
}
