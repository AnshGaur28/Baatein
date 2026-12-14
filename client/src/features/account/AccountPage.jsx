import { useMutation } from '@tanstack/react-query';
import { useAuth } from '../auth/AuthContext';
import { DesktopSwitch } from '../notifications/NotificationBell';
import { showError, showToast } from '../../components/toast';
import { Button, Card, Field, fieldError, FormError } from '../../components/ui';
import { api } from '../../lib/api';
import { usePageTitle } from '../../lib/hooks';
import { useForm } from '../../lib/useForm';

export function AccountPage() {
  const { user, signOut } = useAuth();
  usePageTitle('Your account');
  const everywhere = useMutation({ mutationFn: () => signOut({ everywhere: true }), onError: showError });
  return (
    <main className="min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto grid max-w-2xl gap-5 px-4 py-8">
        <h1 className="text-3xl font-bold tracking-tight">Your account</h1>
        {user.email && !user.emailVerified && <ConfirmEmail />}
        <Profile />
        <Card className="overflow-hidden">
          <h2 className="px-5 pt-5 text-lg font-semibold">On this device</h2>
          <DesktopSwitch />
        </Card>
        <Password />
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h2 className="text-lg font-semibold">Sign out everywhere</h2>
            <p className="text-sm text-muted">Ends your sessions on all devices, this one included.</p>
          </div>
          <Button variant="danger" busy={everywhere.isPending} onClick={() => everywhere.mutate()}>
            Sign out everywhere
          </Button>
        </Card>
      </div>
    </main>
  );
}

function ConfirmEmail() {
  const { user } = useAuth();
  const resend = useMutation({ mutationFn: () => api.post('/auth/resend-verification'), onError: showError });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-note-line bg-note px-5 py-4 text-sm text-note-ink">
      <p className="min-w-60 flex-1">
        {resend.isSuccess
          ? `A new link is on its way to ${user.email}.`
          : `Confirm ${user.email} to get an email when you miss a reply. We sent you a link when you signed up.`}
      </p>
      {!resend.isSuccess && (
        <Button variant="secondary" busy={resend.isPending} onClick={() => resend.mutate()} className="text-ink">
          Send it again
        </Button>
      )}
    </div>
  );
}

function Profile() {
  const { user, setUser } = useAuth();
  const form = useForm(
    ({ name, mobile, emailNotifications }) =>
      api.put('/users/me', { name, mobile, emailNotifications: emailNotifications === 'on' }),
    {
      onSuccess: (updated) => {
        setUser(updated);
        showToast('Saved');
      },
    },
  );
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">Profile</h2>
      <form onSubmit={form.onSubmit} className="mt-4 grid gap-4" noValidate>
        <FormError error={form.error} />
        <Field label="Name" name="name" autoComplete="name" defaultValue={user.name} error={fieldError(form.error, 'name')} />
        {user.email && <Field label="Email" value={user.email} readOnly hint="Your email address cannot be changed here." />}
        <Field
          label="Phone (optional)"
          name="mobile"
          type="tel"
          autoComplete="tel"
          defaultValue={user.mobile ?? ''}
          error={fieldError(form.error, 'mobile')}
        />
        {user.role === 'customer' ? (
          <label className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              name="emailNotifications"
              defaultChecked={user.preferences.emailNotifications}
              className="size-5 accent-pine"
            />
            Email me when I miss a reply
          </label>
        ) : (
          <input type="hidden" name="emailNotifications" value="on" />
        )}
        <Button type="submit" busy={form.isPending} className="justify-self-start">
          Save
        </Button>
      </form>
    </Card>
  );
}

function Password() {
  const { user, setUser } = useAuth();
  const form = useForm((body) => api.post('/auth/change-password', body), {
    onSuccess: () => {
      setUser({ ...user, hasPassword: true });
      showToast('Your password is saved. Other devices were signed out.');
    },
  });
  // Somebody who came with X may have no address to sign in with.
  if (!user.email && !user.username) return null;
  return (
    <Card className="p-5">
      <h2 className="text-lg font-semibold">{user.hasPassword ? 'Change password' : 'Set a password'}</h2>
      <form key={form.isSuccess} onSubmit={form.onSubmit} className="mt-4 grid gap-4" noValidate>
        <FormError error={form.error} />
        {user.hasPassword && (
          <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" />
        )}
        <Field
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint="At least 10 characters"
          error={fieldError(form.error, 'password')}
        />
        <Button type="submit" busy={form.isPending} className="justify-self-start">
          Save password
        </Button>
      </form>
    </Card>
  );
}
