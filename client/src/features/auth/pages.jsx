import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { SignedIn } from './guards';
import { useAuth } from './AuthContext';
import { AuthLayout, textLink } from './AuthLayout';
import { SocialButtons } from './SocialButtons';
import { Button, ButtonLink, Field, fieldError, FormError, Loading, LoadError } from '../../components/ui';
import { api, ApiError } from '../../lib/api';
import { DRAFT, session } from '../../lib/storage';
import { useForm } from '../../lib/useForm';

const PASSWORD_HINT = 'At least 10 characters';

export function LoginPage() {
  const { signIn } = useAuth();
  const [params] = useSearchParams();
  const form = useForm((body) => api.post('/auth/login', body), { onSuccess: signIn });
  const socialError = params.get('error');
  return (
    <AuthLayout
      title="Sign in"
      footer={
        <>
          New here?{' '}
          <Link to="/signup" className={textLink}>
            Create an account
          </Link>
        </>
      }
    >
      <SocialButtons />
      <form onSubmit={form.onSubmit} className="grid gap-4" noValidate>
        <FormError error={form.error ?? (socialError && form.isIdle ? new ApiError(0, { message: socialError }) : null)} />
        <Field
          label="Email"
          name="identifier"
          autoComplete="username"
          autoCapitalize="none"
          inputMode="email"
          error={fieldError(form.error, 'identifier')}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="current-password"
          error={fieldError(form.error, 'password')}
        />
        <Button type="submit" busy={form.isPending}>
          Sign in
        </Button>
        <Link to="/forgot-password" className={`text-sm ${textLink}`}>
          Forgot your password?
        </Link>
      </form>
    </AuthLayout>
  );
}

export function SignupPage() {
  const { signIn } = useAuth();
  const form = useForm((body) => api.post('/auth/register', body), { onSuccess: signIn });
  return (
    <AuthLayout
      title="Create your account"
      intro={
        session.get(DRAFT)
          ? 'Your message is saved. You can send it on the next screen.'
          : 'So the team knows who they are talking to, and you can come back to the conversation.'
      }
      footer={
        <>
          Already have one?{' '}
          <Link to="/login" className={textLink}>
            Sign in
          </Link>
        </>
      }
    >
      <SocialButtons />
      <form onSubmit={form.onSubmit} className="grid gap-4" noValidate>
        <FormError error={form.error} />
        <Field label="Name" name="name" autoComplete="name" error={fieldError(form.error, 'name')} />
        <Field label="Email" name="email" type="email" autoComplete="email" error={fieldError(form.error, 'email')} />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={fieldError(form.error, 'password')}
        />
        <Button type="submit" busy={form.isPending}>
          Create account
        </Button>
      </form>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const form = useForm((body) => api.post('/auth/forgot-password', body));
  return (
    <AuthLayout
      title="Reset your password"
      intro={form.isSuccess ? undefined : 'Enter your email address and we will send you a link.'}
      footer={
        <Link to="/login" className={textLink}>
          Back to sign in
        </Link>
      }
    >
      {form.isSuccess ? (
        <p role="status">If there is an account for {form.variables.email}, a link is on its way. It works for one hour.</p>
      ) : (
        <form onSubmit={form.onSubmit} className="grid gap-4" noValidate>
          <FormError error={form.error} />
          <Field label="Email" name="email" type="email" autoComplete="email" error={fieldError(form.error, 'email')} />
          <Button type="submit" busy={form.isPending}>
            Send link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const form = useForm((body) => api.post('/auth/reset-password', { ...body, token: params.get('token') ?? '' }), {
    onSuccess: () => navigate('/login', { replace: true }),
  });
  const badLink = fieldError(form.error, 'token');
  return (
    <AuthLayout title="Choose a new password" intro="You will be signed out on all devices.">
      <form onSubmit={form.onSubmit} className="grid gap-4" noValidate>
        <FormError error={badLink ? new ApiError(400, { message: 'This link is incomplete' }) : form.error} />
        <Field
          label="New password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={fieldError(form.error, 'password')}
        />
        <Button type="submit" busy={form.isPending}>
          Save password
        </Button>
        <Link to="/forgot-password" className={`text-sm ${textLink}`}>
          Ask for a new link
        </Link>
      </form>
    </AuthLayout>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const { user, restore } = useAuth();
  const started = useRef(false);
  const { mutate, isSuccess, error } = useMutation({
    mutationFn: () => api.post('/auth/verify-email', { token: params.get('token') ?? '' }),
    onSuccess: () => user && restore(),
  });
  useEffect(() => {
    // The link works once, so a second run in development would fail.
    if (started.current) return;
    started.current = true;
    mutate();
  }, [mutate]);

  if (error) {
    return (
      <AuthLayout title="This link does not work" intro="It may have been used already, or it is too old.">
        <ButtonLink to={user ? '/account' : '/login'}>{user ? 'Send a new link' : 'Sign in'}</ButtonLink>
      </AuthLayout>
    );
  }
  if (!isSuccess) return <Loading className="min-h-dvh" label="Confirming your address" />;
  return (
    <AuthLayout title="Your address is confirmed" intro="We can now email you when you miss a reply.">
      <ButtonLink to={user ? '/chat' : '/login'}>{user ? 'Back to the chat' : 'Sign in'}</ButtonLink>
    </AuthLayout>
  );
}

export function InvitePage() {
  const { token } = useParams();
  const { user, signIn, signOut } = useAuth();
  const [joined, setJoined] = useState(false);
  const invite = useQuery({
    queryKey: ['invite', token],
    queryFn: () => api.get(`/auth/invites/${token}`),
    retry: false,
    staleTime: Infinity,
    enabled: !joined,
  });
  const form = useForm((body) => api.post(`/auth/invites/${token}/accept`, body), {
    onSuccess: (data) => {
      setJoined(true);
      signIn(data);
    },
  });

  if (joined && user) return <SignedIn user={user} />;
  if (invite.isPending) return <Loading className="min-h-dvh" />;
  if (invite.error) {
    return (
      <AuthLayout title="Join the team">
        <LoadError
          className="py-4"
          error={invite.error}
          onRetry={invite.error.code === 'offline' ? invite.refetch : undefined}
        />
      </AuthLayout>
    );
  }
  if (user) {
    return (
      <AuthLayout
        title="Join the team"
        intro={`This invitation is for ${invite.data.email}. You are signed in as ${user.email ?? user.name}.`}
      >
        <Button onClick={() => signOut()}>Sign out and continue</Button>
      </AuthLayout>
    );
  }
  return (
    <AuthLayout
      title="Join the team"
      intro={`You were invited as ${invite.data.role === 'admin' ? 'an admin' : 'an agent'} with ${invite.data.email}.`}
    >
      <form onSubmit={form.onSubmit} className="grid gap-4" noValidate>
        <FormError error={form.error} />
        <Field
          label="Name"
          name="name"
          autoComplete="name"
          hint="Customers see this name."
          error={fieldError(form.error, 'name')}
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          hint={PASSWORD_HINT}
          error={fieldError(form.error, 'password')}
        />
        <Button type="submit" busy={form.isPending}>
          Join
        </Button>
      </form>
    </AuthLayout>
  );
}
