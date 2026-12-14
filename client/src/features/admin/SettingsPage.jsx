import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { PageHeader } from './AdminLayout';
import { showToast } from '../../components/toast';
import { Button, Card, Field, fieldError, FormError, IconButton, Loading, LoadError } from '../../components/ui';
import { api } from '../../lib/api';
import { usePageTitle } from '../../lib/hooks';

export function SettingsPage() {
  usePageTitle('Settings');
  const settings = useQuery({
    queryKey: ['settings'],
    queryFn: () => api.get('/settings'),
    refetchOnWindowFocus: false,
  });
  return (
    <>
      <PageHeader title="Settings" />
      {settings.isPending && <Loading />}
      {settings.error && !settings.data && <LoadError error={settings.error} onRetry={settings.refetch} />}
      {settings.data && <SettingsForm saved={settings.data} />}
    </>
  );
}

const withKey = (reply) => ({ ...reply, key: crypto.randomUUID() });

function SettingsForm({ saved }) {
  const queryClient = useQueryClient();
  const [companyName, setCompanyName] = useState(saved.companyName);
  const [welcomeMessage, setWelcomeMessage] = useState(saved.welcomeMessage);
  const [replies, setReplies] = useState(() => saved.savedReplies.map(withKey));
  const save = useMutation({
    mutationFn: () =>
      api.put('/settings', {
        companyName,
        welcomeMessage,
        savedReplies: replies.map(({ title, body }) => ({ title, body })),
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(['settings'], updated);
      queryClient.invalidateQueries({ queryKey: ['public-config'] });
      showToast('Saved');
    },
  });
  const change = (key, changes) =>
    setReplies((all) => all.map((reply) => (reply.key === key ? { ...reply, ...changes } : reply)));

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
      className="grid max-w-2xl gap-5"
    >
      <Card className="grid gap-4 p-5">
        <h2 className="text-lg font-semibold">What customers see</h2>
        <Field
          label="Company name"
          maxLength={60}
          value={companyName}
          onChange={(event) => setCompanyName(event.target.value)}
          error={fieldError(save.error, 'companyName')}
        />
        <Field
          as="textarea"
          rows={3}
          label="Welcome message"
          hint="Shown above the first message."
          maxLength={300}
          value={welcomeMessage}
          onChange={(event) => setWelcomeMessage(event.target.value)}
          error={fieldError(save.error, 'welcomeMessage')}
        />
      </Card>
      <Card className="grid gap-4 p-5">
        <div>
          <h2 className="text-lg font-semibold">Saved replies</h2>
          <p className="text-sm text-muted">The team can insert these while answering.</p>
        </div>
        {replies.map((reply, index) => (
          <div key={reply.key} className="flex gap-2 border-t border-line pt-4">
            <div className="grid flex-1 gap-3">
              <Field
                label="Title"
                maxLength={60}
                value={reply.title}
                onChange={(event) => change(reply.key, { title: event.target.value })}
                error={fieldError(save.error, `savedReplies.${index}.title`)}
              />
              <Field
                as="textarea"
                rows={3}
                label="Text"
                maxLength={2000}
                value={reply.body}
                onChange={(event) => change(reply.key, { body: event.target.value })}
                error={fieldError(save.error, `savedReplies.${index}.body`)}
              />
            </div>
            <IconButton
              label={`Delete ${reply.title || 'this reply'}`}
              onClick={() => setReplies((all) => all.filter((item) => item.key !== reply.key))}
            >
              <Trash2 className="size-4" />
            </IconButton>
          </div>
        ))}
        <Button
          variant="secondary"
          className="justify-self-start"
          disabled={replies.length >= 50}
          onClick={() => setReplies((all) => [...all, withKey({ title: '', body: '' })])}
        >
          <Plus className="size-4" aria-hidden />
          Add a reply
        </Button>
      </Card>
      <FormError error={save.error} />
      <Button type="submit" busy={save.isPending} className="justify-self-start">
        Save settings
      </Button>
    </form>
  );
}
