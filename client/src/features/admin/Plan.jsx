import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { showError, showToast } from '../../components/toast';
import { Button, Dialog, Field, fieldError, FormError, inputClass } from '../../components/ui';
import { api } from '../../lib/api';
import { formatPlainDate } from '../../lib/format';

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

function useReload() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all(
      ['admin-websites', 'admin-companies'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );
}

function describe({ plan, planStatus, paidUntil, worksUntil }) {
  if (plan === 'none') return 'The chat does not end.';
  const until = formatPlainDate(paidUntil);
  if (planStatus === 'active') return `Paid until ${until}`;
  if (planStatus === 'grace') return `Ended on ${until}. The chat still works until ${formatPlainDate(worksUntil)}.`;
  return `Ended on ${until}. The bubble is not shown any more.`;
}

// Everybody sees the plan of their website. Only the company that runs Baatein can change it.
export function Plan({ website, title, editable }) {
  const [editing, setEditing] = useState(false);
  const reload = useReload();
  const extend = useMutation({
    mutationFn: () => api.post(`/admin/websites/${website.id}/extend`),
    onSuccess: ({ paidUntil }) => {
      showToast(`Paid until ${formatPlainDate(paidUntil)}`);
      return reload();
    },
    onError: showError,
  });
  const plan = PLANS[website.plan];

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="truncate text-sm font-semibold">{title ?? `Plan: ${plan.label}`}</h3>
        <p className={`text-sm ${website.planStatus === 'active' ? 'text-muted' : 'font-medium text-danger'}`}>
          {title && website.plan !== 'none' && `${plan.label}. `}
          {describe(website)}
        </p>
      </div>
      {editable && (
        <div className="flex flex-wrap gap-2">
          {plan.extend && (
            <Button variant="secondary" busy={extend.isPending} onClick={() => extend.mutate()}>
              {plan.extend}
            </Button>
          )}
          <Button variant="secondary" aria-label={`Change the plan of ${website.name}`} onClick={() => setEditing(true)}>
            Change plan
          </Button>
          <Dialog open={editing} onClose={() => setEditing(false)} title={`Plan of ${website.name}`}>
            <PlanForm
              website={website}
              onSaved={() => {
                setEditing(false);
                return reload();
              }}
            />
          </Dialog>
        </div>
      )}
    </div>
  );
}

function PlanForm({ website, onSaved }) {
  const [plan, setPlan] = useState(website.plan);
  const [paidUntil, setPaidUntil] = useState(website.paidUntil ?? '');
  const [ownerEmail, setOwnerEmail] = useState(website.ownerEmail ?? '');
  const save = useMutation({
    mutationFn: () => api.put(`/admin/websites/${website.id}/plan`, { plan, paidUntil, ownerEmail }),
    onSuccess: () => {
      showToast('Saved');
      return onSaved();
    },
  });
  const choose = ({ target: { value } }) => {
    setPlan(value);
    if (PLANS[value].months) setPaidUntil(inMonths(PLANS[value].months));
  };

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
      className="grid gap-4"
    >
      <label className="text-sm font-semibold">
        Plan
        <select value={plan} onChange={choose} className={`${inputClass} mt-1.5 h-11`}>
          {Object.entries(PLANS).map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {plan !== 'none' && (
        <>
          <Field
            type="date"
            label="Paid until"
            hint="The bubble disappears 7 days after this date, unless you extend it."
            value={paidUntil}
            onChange={(event) => setPaidUntil(event.target.value)}
            error={fieldError(save.error, 'paidUntil')}
          />
          <Field
            type="email"
            label="Email of the owner"
            placeholder="name@example.com"
            hint="Gets an email a week before the plan ends, when it has ended and when the chat is off."
            value={ownerEmail}
            onChange={(event) => setOwnerEmail(event.target.value)}
            error={fieldError(save.error, 'ownerEmail')}
          />
        </>
      )}
      <FormError error={save.error} />
      <Button type="submit" busy={save.isPending} className="justify-self-start">
        Save
      </Button>
    </form>
  );
}
