import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { applyConversation } from '../chat/cache';
import { useRealtime } from '../chat/RealtimeContext';
import { showToast } from '../../components/toast';
import { Avatar, Button, Dialog, Empty, Field, FormError, Loading, LoadError } from '../../components/ui';
import { api } from '../../lib/api';

export function TransferDialog({ open, onClose, conversation }) {
  return (
    <Dialog open={open} onClose={onClose} title="Pass on to a colleague">
      <TransferForm conversation={conversation} onDone={onClose} />
    </Dialog>
  );
}

function TransferForm({ conversation, onDone }) {
  const { user } = useAuth();
  const { presence } = useRealtime();
  const queryClient = useQueryClient();
  const [agentId, setAgentId] = useState(null);
  const [note, setNote] = useState('');
  const team = useQuery({ queryKey: ['team'], queryFn: () => api.get('/users/team') });
  const transfer = useMutation({
    mutationFn: () => api.post(`/conversations/${conversation.id}/transfer`, { agentId, note: note.trim() || undefined }),
    onSuccess: (updated) => {
      applyConversation(queryClient, updated);
      showToast(`Passed on to ${updated.assignee.name}`);
      onDone();
    },
  });

  if (team.isPending) return <Loading />;
  if (team.error) return <LoadError error={team.error} onRetry={team.refetch} />;

  const isOnline = (person) => presence[person.id] ?? person.online;
  const colleagues = team.data
    .filter((person) => person.id !== user.id && person.id !== conversation.assignee?.id)
    .sort((a, b) => isOnline(b) - isOnline(a));
  if (colleagues.length === 0) {
    return <Empty title="There is nobody to pass this to" className="py-6">An admin can invite more people to the team.</Empty>;
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        transfer.mutate();
      }}
      className="grid gap-4"
    >
      <fieldset>
        <legend className="sr-only">Colleague</legend>
        <div className="grid max-h-64 gap-1 overflow-y-auto">
          {colleagues.map((person) => (
            <label
              key={person.id}
              className="flex cursor-pointer items-center gap-3 rounded-xl border border-transparent px-3 py-2 hover:bg-raised has-checked:border-pine has-checked:bg-pine-soft has-focus-visible:outline-2"
            >
              <input
                type="radio"
                name="agent"
                value={person.id}
                checked={agentId === person.id}
                onChange={() => setAgentId(person.id)}
                className="sr-only"
              />
              <Avatar user={person} online={isOnline(person)} />
              <span className="flex-1 text-sm font-semibold">{person.name}</span>
              <span className="text-sm text-muted">{isOnline(person) ? 'Online' : 'Offline'}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        as="textarea"
        rows={3}
        label="Note (optional)"
        hint="Only your team sees this."
        maxLength={5000}
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <FormError error={transfer.error} />
      <Button type="submit" disabled={!agentId} busy={transfer.isPending}>
        Pass on
      </Button>
    </form>
  );
}
