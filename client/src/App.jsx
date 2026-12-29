import { Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { PageBoundary } from './components/PageBoundary';
import { Toasts } from './components/toast';
import { ButtonLink, Empty, Loading, LoadError } from './components/ui';
import { useAuth } from './features/auth/AuthContext';
import { RequireRole, SignedOutOnly } from './features/auth/guards';
import {
  ForgotPasswordPage,
  InvitePage,
  LoginPage,
  ResetPasswordPage,
  SignupPage,
  VerifyEmailPage,
} from './features/auth/pages';
import { LandingPage } from './features/landing/LandingPage';
import { lazyPage } from './lib/lazyPage';

// Visitors download only the start and sign-in pages, customers not the inbox.
const AppShell = lazyPage(() => import('./components/AppShell'), 'AppShell');
const ChatPage = lazyPage(() => import('./features/customer/ChatPage'), 'ChatPage');
const InboxPage = lazyPage(() => import('./features/inbox/InboxPage'), 'InboxPage');
const AdminLayout = lazyPage(() => import('./features/admin/AdminLayout'), 'AdminLayout');
const OverviewPage = lazyPage(() => import('./features/admin/OverviewPage'), 'OverviewPage');
const TeamPage = lazyPage(() => import('./features/admin/TeamPage'), 'TeamPage');
const ConversationsPage = lazyPage(() => import('./features/admin/ConversationsPage'), 'ConversationsPage');
const WebsitesPage = lazyPage(() => import('./features/admin/WebsitesPage'), 'WebsitesPage');
const CompaniesPage = lazyPage(() => import('./features/admin/CompaniesPage'), 'CompaniesPage');
const SettingsPage = lazyPage(() => import('./features/admin/SettingsPage'), 'SettingsPage');
const AccountPage = lazyPage(() => import('./features/account/AccountPage'), 'AccountPage');
const PrivacyPage = lazyPage(() => import('./features/legal/PrivacyPage'), 'PrivacyPage');

export function App() {
  const { status, error, restore } = useAuth();
  if (status === 'loading') return <Loading className="min-h-dvh" />;
  if (status === 'error') {
    return (
      <main className="grid min-h-dvh place-items-center">
        <LoadError error={error} onRetry={restore} />
      </main>
    );
  }

  return (
    <>
      <PageBoundary>
        <Suspense fallback={<Loading className="min-h-dvh" />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route element={<SignedOutOnly />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
            </Route>
            {/* Google and X lead here. Signed in by now, or sent to the login page. */}
            <Route path="/auth/callback" element={<SignedOutOnly />}>
              <Route index element={<Navigate to="/login" replace />} />
            </Route>
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/invite/:token" element={<InvitePage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
  
            <Route element={<RequireRole roles={['customer', 'agent', 'admin']} />}>
              <Route element={<AppShell />}>
                <Route path="/account" element={<AccountPage />} />
                <Route element={<RequireRole roles={['customer']} />}>
                  <Route path="/chat/:id?" element={<ChatPage />} />
                </Route>
                <Route element={<RequireRole roles={['agent', 'admin']} />}>
                  <Route path="/inbox/:id?" element={<InboxPage />} />
                </Route>
                <Route element={<RequireRole roles={['admin']} />}>
                  <Route path="/admin" element={<AdminLayout />}>
                    <Route index element={<OverviewPage />} />
                    <Route path="team" element={<TeamPage />} />
                    <Route path="conversations" element={<ConversationsPage />} />
                    <Route path="websites" element={<WebsitesPage />} />
                    <Route path="companies" element={<CompaniesPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  </Route>
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </PageBoundary>
      <Toasts />
    </>
  );
}

const NotFound = () => (
  <main className="grid min-h-dvh place-items-center">
    <Empty title="There is nothing here">
      <p>The address may be wrong, or the page has moved.</p>
      <ButtonLink to="/" variant="secondary" className="mt-4">
        Go to the start page
      </ButtonLink>
    </Empty>
  </main>
);
