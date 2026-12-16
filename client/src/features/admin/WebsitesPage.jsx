import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Plus } from 'lucide-react';
import { PageHeader } from './AdminLayout';
import { CopyField } from '../../components/CopyField';
import { showError, showToast } from '../../components/toast';
import { Button, Card, Dialog, Empty, Field, fieldError, FormError, inputClass, Loading, LoadError } from '../../components/ui';
import { api } from '../../lib/api';
import { textOn } from '../../lib/colour';
import { formatPlainDate } from '../../lib/format';
import { usePageTitle } from '../../lib/hooks';

const KEY = ['admin-websites'];
const NEW = {
  name: '',
  origins: [],
  colour: '#0b5d4b',
  greeting: 'Hi! How can we help?',
  position: 'right',
  enabled: true,
  plan: 'none',
  paidUntil: null,
  ownerEmail: null,
};
const PLANS = {
  none: { label: 'No end date' },
  monthly: { label: 'Monthly', months: 1, extend: 'Extend by a month' },
  yearly: { label: 'Yearly', months: 12, extend: 'Extend by a year' },
};

function inMonths(count) {
  const date = new Date();
  const dayOfMonth = date.getDate();
  date.setMonth(date.getMonth() + count);
  // 31 January plus a month is the last day of February
  if (date.getDate() !== dayOfMonth) date.setDate(0);
  return date.toLocaleDateString('sv');
}

export function WebsitesPage() {
  usePageTitle('Websites');
  const [editing, setEditing] = useState(null);
  const websites = useQuery({ queryKey: KEY, queryFn: () => api.get('/admin/websites') });
  const close = () => setEditing(null);

  return (
    <>
      <PageHeader title="Websites">
        <Button onClick={() => setEditing(NEW)}>
          <Plus className="size-4" aria-hidden />
          Add a website
        </Button>
      </PageHeader>
      {websites.isPending && <Loading />}
      {websites.error && !websites.data && <LoadError error={websites.error} onRetry={websites.refetch} />}
      {websites.data?.length === 0 && (
        <Empty title="Put the chat on your website">
          Visitors write in a bubble in the corner of the page, without signing up. You answer in the inbox.
        </Empty>
      )}
      <div className="grid gap-5">
        {websites.data?.map((website) => (
          <Website key={website.id} website={website} onEdit={() => setEditing(website)} />
        ))}
      </div>
      <Dialog
        open={editing !== null}
        onClose={close}
        title={editing?.id ? 'Edit website' : 'Add a website'}
        className="max-w-3xl"
      >
        {editing && <WebsiteForm key={editing.id ?? 'new'} saved={editing} onSaved={close} />}
      </Dialog>
    </>
  );
}

const snippet = (website) =>
  `<script async src="${window.location.origin}/widget.js" data-website="${website.key}"></script>`;

function Website({ website, onEdit }) {
  return (
    <Card className="grid gap-5 p-5">
      <div className="flex flex-wrap items-start gap-3">
        <Bubble colour={website.colour} className="size-10" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-semibold">{website.name}</h2>
          <p className="text-sm break-words text-muted">{website.origins.join(', ')}</p>
        </div>
        {!website.enabled && <span className="py-2 text-sm font-medium text-muted">Switched off</span>}
        <Button variant="secondary" onClick={onEdit}>
          Edit
        </Button>
      </div>
      {website.plan !== 'none' && <Plan website={website} />}
      <div>
        <h3 className="mb-1.5 text-sm font-semibold">Show the bubble</h3>
        <p className="mb-2 text-sm text-muted">
          Paste this into every page, just before <code>{'</body>'}</code>.
        </p>
        <CopyField label={`Snippet for ${website.name}`} rows={2} value={snippet(website)} />
      </div>
      <Secret website={website} />
    </Card>
  );
}

function Plan({ website }) {
  const queryClient = useQueryClient();
  const { label, extend } = PLANS[website.plan];
  const save = useMutation({
    mutationFn: () => api.post(`/admin/websites/${website.id}/extend`),
    onSuccess: ({ paidUntil }) => {
      showToast(`Paid until ${formatPlainDate(paidUntil)}`);
      return queryClient.invalidateQueries({ queryKey: KEY });
    },
    onError: showError,
  });
  const paidUntil = formatPlainDate(website.paidUntil);
  const text = {
    active: `Paid until ${paidUntil}`,
    grace: `Ended on ${paidUntil}. The chat still works until ${formatPlainDate(website.worksUntil)}.`,
    expired: `Ended on ${paidUntil}. The bubble is not shown any more.`,
  }[website.planStatus];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold">{label} plan</h3>
        <p className={`text-sm ${website.planStatus === 'active' ? 'text-muted' : 'font-medium text-danger'}`}>{text}</p>
      </div>
      <Button variant="secondary" busy={save.isPending} onClick={() => save.mutate()}>
        {extend}
      </Button>
    </div>
  );
}

function Secret({ website }) {
  const [asking, setAsking] = useState(false);
  const path = `/admin/websites/${website.id}/secret`;
  const show = useMutation({ mutationFn: () => api.get(path), onError: showError });
  const replace = useMutation({
    mutationFn: () => api.post(path),
    onSuccess: () => {
      setAsking(false);
      showToast('The secret was replaced');
    },
    onError: showError,
  });
  const secret = replace.data?.secret ?? show.data?.secret;

  return (
    <div>
      <h3 className="mb-1.5 text-sm font-semibold">Recognise people who are signed in (optional)</h3>
      <p className="mb-2 max-w-2xl text-sm text-muted">
        The server of the website signs a JWT (HS256) with this secret and the claims sub, name, email and exp. The page
        passes it on with <code className="break-words">{"Baatein.push(['setUser', token])"}</code>. Never put the secret
        itself in the page.
      </p>
      {secret ? (
        <div className="grid gap-2">
          <CopyField label={`Secret of ${website.name}`} value={secret} />
          <Button variant="danger" className="justify-self-start" onClick={() => setAsking(true)}>
            Replace the secret
          </Button>
        </div>
      ) : (
        <Button variant="secondary" busy={show.isPending} onClick={() => show.mutate()}>
          Show the secret
        </Button>
      )}
      <Dialog open={asking} onClose={() => setAsking(false)} title="Replace the secret?">
        <p className="text-sm text-muted">
          The old one stops working at once. Until the website has the new one, people who are signed in there cannot use
          the chat.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setAsking(false)}>
            Keep
          </Button>
          <Button variant="danger" busy={replace.isPending} onClick={() => replace.mutate()}>
            Replace
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function WebsiteForm({ saved, onSaved }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ ...saved, origins: saved.origins.join('\n') });
  const save = useMutation({
    mutationFn: () => {
      const body = { ...form, origins: form.origins.split(/[\s,]+/).filter(Boolean) };
      return saved.id ? api.put(`/admin/websites/${saved.id}`, body) : api.post('/admin/websites', body);
    },
    onSuccess: () => {
      showToast('Saved');
      onSaved();
      queryClient.invalidateQueries({ queryKey: ['websites'] });
      return queryClient.invalidateQueries({ queryKey: KEY });
    },
  });
  const field = (name) => ({
    value: form[name],
    onChange: (event) => setForm((known) => ({ ...known, [name]: event.target.value })),
    error: fieldError(save.error, name),
  });
  // Of one address in the list
  const wrongOrigin = save.error?.details?.find((detail) => detail.field.startsWith('origins'))?.message;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
      className="grid gap-6 sm:grid-cols-[1fr_15rem]"
    >
      <div className="grid gap-4">
        <Field label="Name" hint="Shown at the top of the chat." maxLength={60} {...field('name')} />
        <Field
          as="textarea"
          rows={2}
          label="Addresses"
          placeholder="https://www.example.com"
          hint="One per line. The bubble only appears on these. http://localhost works for testing."
          {...field('origins')}
          error={wrongOrigin}
        />
        <Field as="textarea" rows={2} label="Greeting" maxLength={300} {...field('greeting')} />
        <div className="flex gap-4">
          <label className="flex-1 text-sm font-semibold">
            Colour
            <input
              type="color"
              value={form.colour}
              onChange={field('colour').onChange}
              className="mt-1.5 block h-11 w-full cursor-pointer rounded-lg border border-line bg-surface p-1"
            />
          </label>
          <label className="flex-1 text-sm font-semibold">
            Corner
            <select value={form.position} onChange={field('position').onChange} className={`${inputClass} mt-1.5 h-11`}>
              <option value="right">Right</option>
              <option value="left">Left</option>
            </select>
          </label>
        </div>
        <div className="flex gap-4">
          <label className="flex-1 text-sm font-semibold">
            Plan
            <select
              value={form.plan}
              onChange={({ target: { value } }) =>
                setForm({ ...form, plan: value, paidUntil: value === 'none' ? null : inMonths(PLANS[value].months) })
              }
              className={`${inputClass} mt-1.5 h-11`}
            >
              {Object.entries(PLANS).map(([value, { label }]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {form.plan !== 'none' && (
            <Field type="date" label="Paid until" className="flex-1" {...field('paidUntil')} value={form.paidUntil ?? ''} />
          )}
        </div>
        {form.plan !== 'none' && (
          <>
            <p className="-mt-2 text-sm text-muted">
              The bubble disappears 7 days after this date, unless you extend it.
            </p>
            <Field
              type="email"
              label="Email of the owner (optional)"
              placeholder="name@example.com"
              hint="Gets an email a week before the plan ends, when it has ended and when the chat is off. So do the admins."
              {...field('ownerEmail')}
              value={form.ownerEmail ?? ''}
            />
          </>
        )}
        <label className="flex items-center gap-2.5 text-sm font-semibold">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
            className="size-4 accent-pine"
          />
          Show the bubble on this website
        </label>
        <FormError error={save.error} />
        <Button type="submit" busy={save.isPending} className="justify-self-start">
          Save
        </Button>
      </div>
      <Preview website={form} />
    </form>
  );
}

const Bubble = ({ colour, className }) => (
  <span
    aria-hidden
    className={`grid shrink-0 place-items-center rounded-full ${className}`}
    style={{ background: colour, color: textOn(colour) }}
  >
    <MessageCircle className="size-1/2" />
  </span>
);

const Preview = ({ website }) => (
  <div aria-hidden className="flex flex-col justify-end gap-3 rounded-xl border border-line bg-canvas p-4 max-sm:hidden">
    <div className="overflow-hidden rounded-xl bg-white text-[#14231d] shadow-lg">
      <p
        className="truncate px-3 py-2 font-display text-sm font-bold"
        style={{ background: website.colour, color: textOn(website.colour) }}
      >
        {website.name || 'Name'}
      </p>
      <p className="line-clamp-4 px-3 pt-3 font-display text-sm font-bold break-words whitespace-pre-line">
        {website.greeting}
      </p>
      <p className="mx-3 my-3 h-16 rounded-lg border border-[#d3ddd7]" />
    </div>
    <Bubble colour={website.colour} className={`size-11 shadow-lg ${website.position === 'right' ? 'self-end' : ''}`} />
  </div>
);
