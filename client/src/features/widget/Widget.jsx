import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Mail, X } from 'lucide-react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router-dom';
import { chime } from './chime';
import { isFramed, tellHost } from './host';
import { useVisitor } from './useVisitor';
import { AuthContext, useAuth } from '../auth/AuthContext';
import { ConnectionBanner } from '../chat/ConnectionBanner';
import { RealtimeProvider } from '../chat/RealtimeContext';
import { Conversation, ConversationNav, FirstMessage, useOwnConversations } from '../customer/ChatPage';
import { Toasts } from '../../components/toast';
import { Button, Empty, Field, fieldError, FormError, Loading, LoadError } from '../../components/ui';
import { api } from '../../lib/api';
import { textOn } from '../../lib/colour';
import { isPageVisible } from '../../lib/hooks';
import { useForm } from '../../lib/useForm';

// The chat inside the bubble. It shows the same screens as the app for customers,
// in the colour of the website and for people without an account.
export function Widget({ websiteKey }) {
  const website = useQuery({
    queryKey: ['widget', websiteKey],
    queryFn: () => api.get(`/widget/${websiteKey}`),
    staleTime: Infinity,
  });
  if (!isFramed) {
    return (
      <main className="grid min-h-dvh place-items-center">
        <Empty title="This chat belongs to a website">Open it with the button on that website.</Empty>
      </main>
    );
  }
  if (website.error) return <LoadError error={website.error} onRetry={website.refetch} />;
  if (!website.data) return <Loading className="min-h-dvh" />;
  return <Chat websiteKey={websiteKey} website={website.data} />;
}

function useWebsiteColour(colour) {
  useEffect(() => {
    const { style } = document.documentElement;
    style.setProperty('--pine', colour);
    style.setProperty('--on-pine', textOn(colour));
    style.setProperty('--pine-hover', `color-mix(in srgb, ${colour} 88%, black)`);
    style.setProperty('--pine-soft', `color-mix(in srgb, ${colour} 14%, white)`);
  }, [colour]);
}

function Chat({ websiteKey, website }) {
  useWebsiteColour(website.colour);
  const visitor = useVisitor(websiteKey, website.origins);
  const { status, user, run, open, conversationId, setUser } = visitor;
  const auth = useMemo(() => ({ user, setUser }), [user, setUser]);

  useEffect(() => {
    if (open) document.querySelector('textarea')?.focus();
  }, [open, status]);
  useEffect(() => {
    const onKeyDown = (event) => {
      // An open menu closes first.
      if (event.key === 'Escape' && !event.defaultPrevented) tellHost('close');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const home = <Home website={website} visitor={visitor} />;
  return (
    <AuthContext value={auth}>
      <div className="flex h-dvh flex-col">
        <header className="flex items-center gap-3 bg-pine py-2 pr-2 pl-5 text-on-pine">
          <p className="min-w-0 flex-1 truncate font-display text-lg font-bold">{website.name}</p>
          <button
            type="button"
            aria-label="Close chat"
            onClick={() => tellHost('close')}
            className="grid size-10 place-items-center rounded-lg hover:bg-current/10 focus-visible:outline-current"
          >
            <X className="size-5" />
          </button>
        </header>
        {status === 'loading' && <Loading className="flex-1" />}
        {status === 'error' && <LoadError className="m-auto" error={visitor.error} onRetry={visitor.retry} />}
        {status === 'ready' && (
          // Another person starts again at the beginning.
          <MemoryRouter key={run} initialEntries={[conversationId ? `/chat/${conversationId}` : '/chat']}>
            {user ? (
              <RealtimeProvider>
                <ConnectionBanner />
                <Unread />
                <Routes>
                  <Route path="/chat" element={home} />
                  <Route path="/chat/:id" element={<OpenConversation />} />
                </Routes>
              </RealtimeProvider>
            ) : (
              home
            )}
          </MemoryRouter>
        )}
        <Toasts />
      </div>
    </AuthContext>
  );
}

function Home({ website, visitor }) {
  return (
    <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="px-5 py-6">
        <h1 className="text-2xl font-bold tracking-tight whitespace-pre-line">{website.greeting}</h1>
        <FirstMessage
          teamOnline={website.teamOnline}
          start={visitor.startConversation}
          onStarted={visitor.showCreated}
        />
      </div>
      {visitor.user && <ConversationNav />}
    </main>
  );
}

function OpenConversation() {
  const { id } = useParams();
  const { user } = useAuth();
  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <Conversation key={id} id={id} />
      {!user.email && <LeaveEmail />}
    </main>
  );
}

function LeaveEmail() {
  const { setUser } = useAuth();
  const [asking, setAsking] = useState(false);
  const form = useForm((body) => api.put('/widget/contact', body), { onSuccess: setUser });
  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="flex min-h-11 items-center justify-center gap-2 border-t border-line bg-surface text-sm font-semibold hover:bg-raised"
      >
        <Mail className="size-4" aria-hidden />
        Leaving? Get the answer by email
      </button>
    );
  }
  return (
    <form onSubmit={form.onSubmit} noValidate className="grid gap-3 border-t border-line bg-surface px-3 py-3">
      <Field
        autoFocus
        label="Your email"
        name="email"
        type="email"
        autoComplete="email"
        error={fieldError(form.error, 'email')}
      />
      <FormError error={form.error} />
      <div className="flex justify-end gap-2">
        <Button variant="quiet" onClick={() => setAsking(false)}>
          Cancel
        </Button>
        <Button type="submit" busy={form.isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}

// Keeps the number on the bubble right, and makes a sound while the chat is closed.
function Unread() {
  const { data } = useOwnConversations();
  const known = useRef(null);
  useEffect(() => {
    if (!data) return;
    const items = data.pages.flatMap((page) => page.items);
    const count = items.reduce((sum, item) => sum + item.unread, 0);
    const isNew = known.current !== null && count > known.current;
    if (count !== known.current) tellHost('unread', { count });
    known.current = count;
    if (!isNew || isPageVisible()) return;
    const newest = items.find((item) => item.unread > 0);
    tellHost('message', { from: newest.assignee?.name ?? null, text: newest.lastMessage.body });
    chime();
  }, [data]);
  return null;
}
