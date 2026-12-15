import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { connectToHost, tellHost } from './host';
import { acceptSession, api, onSignedOut, renewWith } from '../../lib/api';
import { setOnScreen } from '../../lib/hooks';

// Who is chatting. The website tells it: a token from an earlier visit, a signed
// identity, both or nothing. Somebody new gets a session with the first message.
export function useVisitor(websiteKey, origins) {
  const queryClient = useQueryClient();
  const [state, setState] = useState({ status: 'loading', run: 0 });
  const [open, setOpen] = useState(false);
  // Changes nothing on the screen, so it is not part of the state.
  const current = useRef({ run: 0 });

  const setUser = useCallback((user) => setState((known) => ({ ...known, user })), []);

  const adopt = useCallback((session) => {
    const { identity, token: before } = current.current;
    const user = acceptSession(session);
    const token = user ? (session.token ?? before) : undefined;
    current.current.token = token;
    tellHost('session', { token, identified: Boolean(identity) });
    return user;
  }, []);

  const start = useCallback(
    async ({ token, identity }) => {
      const run = current.current.run + 1;
      Object.assign(current.current, { run, token, identity });
      const isCurrent = () => current.current.run === run;
      acceptSession(null);
      setState({ status: 'loading', run });
      try {
        let user = null;
        let conversationId;
        if (token || identity) {
          const session = await api.post(`/widget/${websiteKey}/session`, { token, identity });
          if (!isCurrent()) return;
          user = adopt(session);
        }
        if (user) {
          // Back to where they were, when it is not finished yet.
          const { items } = await api.get('/conversations');
          if (!isCurrent()) return;
          conversationId = items.find((item) => item.status !== 'resolved')?.id;
        }
        queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'widget' });
        setState({ status: 'ready', run, user, conversationId });
      } catch (error) {
        if (isCurrent()) setState({ status: 'error', run, error });
      }
    },
    [websiteKey, adopt, queryClient],
  );

  useEffect(() => {
    if (!origins) return undefined;
    renewWith(() => api.post(`/widget/${websiteKey}/session`, { token: current.current.token }));
    onSignedOut(() => {
      adopt(null);
      setUser(null);
    });
    const show = ({ open: isOpen, page }) => {
      current.current.page = page;
      setOnScreen(isOpen);
      setOpen(isOpen);
    };
    return connectToHost(origins, {
      start(message) {
        show(message);
        start(message);
      },
      visible: show,
    });
  }, [websiteKey, origins, start, adopt, setUser]);

  // The first message of somebody new. Trying again does not create them twice.
  const startConversation = useCallback(
    async (message) => {
      const { token, identity, page } = current.current;
      let created;
      if (!token) created = adopt(await api.post(`/widget/${websiteKey}/visitors`, { identity }));
      current.current.created = created ?? current.current.created;
      return api.post('/conversations', { ...message, page });
    },
    [websiteKey, adopt],
  );
  const showCreated = useCallback(() => {
    const { created } = current.current;
    if (created) setUser(created);
    current.current.created = undefined;
  }, [setUser]);

  const retry = () => start(current.current);
  return { ...state, open, setUser, retry, startConversation, showCreated };
}
