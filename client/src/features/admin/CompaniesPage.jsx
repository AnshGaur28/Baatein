import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { PageHeader } from './AdminLayout';
import { InviteSent } from './InviteSent';
import { Plan } from './Plan';
import { Button, Card, Dialog, Field, fieldError, FormError, Loading, LoadError } from '../../components/ui';
import { api } from '../../lib/api';
import { usePageTitle } from '../../lib/hooks';
import { useForm } from '../../lib/useForm';

const KEY = ['admin-companies'];
const count = (number, one, many) => `${number} ${number === 1 ? one : many}`;

export function CompaniesPage() {
  usePageTitle('Companies');
  const queryClient = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [inviting, setInviting] = useState(null);
  const reload = () => queryClient.invalidateQueries({ queryKey: KEY });
  const companies = useQuery({ queryKey: KEY, queryFn: () => api.get('/admin/companies') });

  return (
    <>
      <PageHeader title="Companies">
        <Button onClick={() => setAdding(true)}>
          <Plus className="size-4" aria-hidden />
          Add a company
        </Button>
      </PageHeader>
      <p className="-mt-3 mb-6 max-w-2xl text-sm text-muted">
        Every company has its own team, websites and chats. You look after their plans, but you cannot read their chats.
      </p>
      {companies.isPending && <Loading />}
      {companies.error && !companies.data && <LoadError error={companies.error} onRetry={companies.refetch} />}
      <div className="grid gap-5">
        {companies.data?.map((company) => (
          <Card key={company.id} className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold">
                  {company.name}
                  {company.home && <span className="font-normal text-muted"> (you)</span>}
                </h2>
                <p className="text-sm text-muted">
                  {count(company.members, 'person', 'people')} in the team,{' '}
                  {count(company.conversations, 'conversation', 'conversations')}
                </p>
              </div>
              {!company.hasAdmin && (
                <Button variant="secondary" onClick={() => setInviting(company)}>
                  Invite an admin
                </Button>
              )}
            </div>
            <ul className="mt-3 divide-y divide-line border-t border-line">
              {company.websites.map((website) => (
                <li key={website.id} className="py-3 last:pb-0">
                  <Plan website={website} title={website.name} editable />
                </li>
              ))}
              {company.websites.length === 0 && <li className="pt-3 text-sm text-muted">No website yet</li>}
            </ul>
          </Card>
        ))}
      </div>
      <Dialog open={adding} onClose={() => setAdding(false)} title="Add a company">
        <CompanyForm onAdded={reload} />
      </Dialog>
      <Dialog open={inviting !== null} onClose={() => setInviting(null)} title={`Invite an admin for ${inviting?.name ?? ''}`}>
        <CompanyForm company={inviting} onAdded={reload} />
      </Dialog>
    </>
  );
}

// Adds a company, or invites somebody to one whose invitation was lost.
function CompanyForm({ company, onAdded }) {
  const path = company ? `/admin/companies/${company.id}/invite` : '/admin/companies';
  const form = useForm((body) => api.post(path, body), { onSuccess: onAdded });
  if (form.isSuccess) {
    return (
      <div className="grid gap-4">
        <InviteSent {...(company ? form.data : form.data.invite)} />
      </div>
    );
  }
  return (
    <form onSubmit={form.onSubmit} className="grid gap-4" noValidate>
      <FormError error={form.error} />
      {!company && (
        <Field autoFocus label="Name" name="name" maxLength={60} error={fieldError(form.error, 'name')} />
      )}
      <Field
        label="Email of their admin"
        name="adminEmail"
        type="email"
        hint="Gets an invitation, and can then add websites and colleagues."
        error={fieldError(form.error, 'adminEmail')}
      />
      <Button type="submit" busy={form.isPending}>
        {company ? 'Send invitation' : 'Add and invite'}
      </Button>
    </form>
  );
}
