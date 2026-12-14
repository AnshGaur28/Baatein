import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, UserPlus } from 'lucide-react';
import { PageHeader } from './AdminLayout';
import { useAuth } from '../auth/AuthContext';
import { useRealtime } from '../chat/RealtimeContext';
import { showError, showToast } from '../../components/toast';
import { Avatar, Button, Card, Dialog, Field, fieldError, FormError, inputClass, Loading, LoadError } from '../../components/ui';
import { api } from '../../lib/api';
import { formatDate, formatMoment } from '../../lib/format';
import { usePageTitle } from '../../lib/hooks';
import { useForm } from '../../lib/useForm';

export function TeamPage() {
  usePageTitle('Team');
  const queryClient = useQueryClient();
  const [inviting, setInviting] = useState(false);
  const [switchingOff, setSwitchingOff] = useState(null);
  const team = useQuery({ queryKey: ['admin-team'], queryFn: () => api.get('/admin/team') });
  const reload = () => queryClient.invalidateQueries({ queryKey: ['admin-team'] });

  const update = useMutation({
    mutationFn: ({ id, role, disabled }) => api.patch(`/admin/team/${id}`, { role, disabled }),
    onSuccess: () => {
      showToast('Saved');
      setSwitchingOff(null);
      return reload();
    },
    onError: showError,
  });
  const cancelInvite = useMutation({
    mutationFn: (id) => api.delete(`/admin/invites/${id}`),
    onSuccess: reload,
    onError: showError,
  });

  return (
    <>
      <PageHeader title="Team">
        <Button onClick={() => setInviting(true)}>
          <UserPlus className="size-4" aria-hidden />
          Invite somebody
        </Button>
      </PageHeader>
      {team.isPending && <Loading />}
      {team.error && !team.data && <LoadError error={team.error} onRetry={team.refetch} />}
      {team.data && (
        <div className="grid grid-cols-1 gap-5">
          <Card>
            <ul className="divide-y divide-line">
              {team.data.members.map((member) => (
                <Member
                  key={member.id}
                  member={member}
                  busy={update.isPending && update.variables.id === member.id}
                  onRole={(role) => update.mutate({ ...member, role })}
                  onSwitch={() =>
                    member.disabled ? update.mutate({ ...member, disabled: false }) : setSwitchingOff(member)
                  }
                />
              ))}
            </ul>
          </Card>
          {team.data.invites.length > 0 && (
            <Card className="p-5">
              <h2 className="text-lg font-semibold">Open invitations</h2>
              <ul className="mt-2 divide-y divide-line">
                {team.data.invites.map((invite) => (
                  <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{invite.email}</span>
                      <span className="text-muted">
                        {invite.role === 'admin' ? 'Admin' : 'Agent'}, works until {formatDate(invite.expiresAt)}
                      </span>
                    </span>
                    <Button
                      variant="danger"
                      busy={cancelInvite.isPending && cancelInvite.variables === invite.id}
                      onClick={() => cancelInvite.mutate(invite.id)}
                    >
                      Cancel invitation
                    </Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
      <Dialog open={inviting} onClose={() => setInviting(false)} title="Invite somebody">
        <InviteForm onInvited={reload} />
      </Dialog>
      <Dialog
        open={switchingOff !== null}
        onClose={() => setSwitchingOff(null)}
        title={`Switch off ${switchingOff?.name ?? ''}?`}
      >
        <p className="text-sm text-muted">
          They are signed out at once and their open conversations go back to the queue. You can switch the account on again
          later.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setSwitchingOff(null)}>
            Keep
          </Button>
          <Button
            variant="danger"
            busy={update.isPending}
            onClick={() => update.mutate({ ...switchingOff, disabled: true })}
          >
            Switch off
          </Button>
        </div>
      </Dialog>
    </>
  );
}

function Member({ member, busy, onRole, onSwitch }) {
  const { user } = useAuth();
  const { presence } = useRealtime();
  const online = presence[member.id] ?? member.online;
  const isMe = member.id === user.id;
  let state = 'Not signed in yet';
  if (member.lastSeenAt) state = `Last seen ${formatMoment(member.lastSeenAt)}`;
  if (online) state = 'Online now';
  if (member.disabled) state = 'Switched off';

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      <span className={`flex min-w-52 flex-1 items-center gap-3 ${member.disabled ? 'opacity-60' : ''}`}>
        <Avatar user={member} online={online && !member.disabled} />
        <span className="min-w-0">
          <span className="block truncate font-semibold">
            {member.name}
            {isMe && <span className="font-normal text-muted"> (you)</span>}
          </span>
          <span className="block truncate text-sm text-muted">{[member.email, state].filter(Boolean).join(' · ')}</span>
        </span>
      </span>
      {isMe ? (
        <span className="text-sm text-muted">{member.role === 'admin' ? 'Admin' : 'Agent'}</span>
      ) : (
        <span className="flex gap-2">
          <select
            value={member.role}
            disabled={busy || member.disabled}
            onChange={(event) => onRole(event.target.value)}
            aria-label={`Role of ${member.name}`}
            className={`${inputClass} w-auto!`}
          >
            <option value="agent">Agent</option>
            <option value="admin">Admin</option>
          </select>
          <Button variant={member.disabled ? 'secondary' : 'danger'} disabled={busy} onClick={onSwitch}>
            {member.disabled ? 'Switch on' : 'Switch off'}
          </Button>
        </span>
      )}
    </li>
  );
}

function InviteForm({ onInvited }) {
  const form = useForm((body) => api.post('/admin/invites', body), { onSuccess: onInvited });
  if (form.isSuccess) {
    const { email, link } = form.data;
    const copy = () =>
      navigator.clipboard.writeText(link).then(
        () => showToast('Copied'),
        () => showError(new Error('The link could not be copied. Select it instead.')),
      );
    return (
      <div className="grid gap-4">
        <p className="text-sm">
          An email is on its way to {email}. You can also share this link yourself. It is shown only now and works once.
        </p>
        <div className="flex gap-2">
          <input
            readOnly
            value={link}
            aria-label="Invitation link"
            onFocus={(event) => event.target.select()}
            className={inputClass}
          />
          <Button variant="secondary" onClick={copy}>
            <Copy className="size-4" aria-hidden />
            Copy
          </Button>
        </div>
        <Button variant="quiet" onClick={() => form.reset()}>
          Invite another person
        </Button>
      </div>
    );
  }
  return (
    <form onSubmit={form.onSubmit} className="grid gap-4" noValidate>
      <FormError error={form.error} />
      <Field autoFocus label="Email" name="email" type="email" error={fieldError(form.error, 'email')} />
      <fieldset className="grid gap-2">
        <legend className="mb-1.5 text-sm font-semibold">Role</legend>
        {[
          ['agent', 'Agent', 'Answers customers'],
          ['admin', 'Admin', 'Also manages the team and the settings'],
        ].map(([value, label, hint]) => (
          <label
            key={value}
            className="flex cursor-pointer items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-sm has-checked:border-pine has-checked:bg-pine-soft"
          >
            <input type="radio" name="role" value={value} defaultChecked={value === 'agent'} className="accent-pine" />
            <span>
              <span className="block font-semibold">{label}</span>
              <span className="text-muted">{hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <Button type="submit" busy={form.isPending}>
        Send invitation
      </Button>
    </form>
  );
}
