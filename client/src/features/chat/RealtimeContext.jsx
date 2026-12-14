import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { addMessage, applyConversation } from './cache';
import { homeOf, isStaff, useAuth } from '../auth/AuthContext';
import { notifyDesktop } from '../notifications/desktop';
import { api, ApiError, freshToken, uploadFile } from '../../lib/api';
import { createOutbox } from '../../lib/outbox';

const RealtimeContext = createContext(null);
export const useRealtime = () => useContext(RealtimeContext);
export const useOutbox = () => {
  const { outbox } = useRealtime();
  return useSyncExternalStore(outbox.subscribe, outbox.getSnapshot);
};

const REPLY_TIMEOUT = 10_000;

function createConnection(queryClient) {
  const socket = io({
    autoConnect: false,
    transports: ['websocket', 'polling'],
    auth: (send) => freshToken().then((token) => send({ token }), () => send({})),
  });

  // Resolves with what the server answered, or throws what went wrong.
  async function ask(event, payload) {
    let reply;
    try {
      reply = await socket.timeout(REPLY_TIMEOUT).emitWithAck(event, payload);
    } catch {
      throw new ApiError(0, { code: 'offline', message: 'The server did not answer' });
    }
    if (!reply.ok) throw new ApiError(0, reply.error);
    return reply;
  }

  async function upload({ conversationId, source }, onProgress) {
    const { name, type, size } = source;
    const { fileId, upload: target } = await api.post('/files', { conversationId, name, type, size });
    await uploadFile(target, source, onProgress);
    return fileId;
  }

  const outbox = createOutbox({
    isConnected: () => socket.connected,
    deliver: (message) => ask('message:send', message),
    upload,
    onSent: (message) => addMessage(queryClient, message),
  });
  return { socket, ask, outbox };
}

export function RealtimeProvider({ children }) {
  const { user } = useAuth();
  // A different person gets a new connection and an empty outbox.
  return <Connection key={user.id} user={user}>{children}</Connection>;
}

function Connection({ user, children }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [{ socket, ask, outbox }] = useState(() => createConnection(queryClient));
  const [status, setStatus] = useState('connecting');
  const [presence, setPresence] = useState({});
  const staff = isStaff(user);
  const home = homeOf(user);

  useEffect(() => {
    let reconnectTimer;
    let wasConnected = false;
    const open = (conversationId) => navigate(`${home}/${conversationId}`);

    const on = {
      connect() {
        setStatus('online');
        setPresence({});
        // Whatever happened during an interruption was not pushed to us.
        if (wasConnected) queryClient.invalidateQueries();
        wasConnected = true;
        outbox.sendWaiting();
      },
      disconnect(reason) {
        setStatus('offline');
        // Socket.IO stays away when the server ended the connection. That
        // happens on sign-out elsewhere, and freshToken() notices it.
        if (reason === 'io server disconnect') reconnectTimer = setTimeout(() => socket.connect(), 500);
      },
      connect_error(error) {
        setStatus('offline');
        // Refused by the server, so Socket.IO does not try again by itself.
        if (error.data) reconnectTimer = setTimeout(() => socket.connect(), 3000);
      },
      'message:new'(message) {
        addMessage(queryClient, message);
        if (message.sender.id !== user.id && (message.kind === 'text' || message.kind === 'file')) {
          const body = message.file ? `Sent a file: ${message.file.name}` : message.body;
          notifyDesktop({ title: message.sender.name, body, conversationId: message.conversationId, open });
        }
      },
      'conversation:updated'(conversation) {
        applyConversation(queryClient, conversation);
        const isNew = staff && conversation.status === 'open' && conversation.unread > 0;
        if (isNew) {
          notifyDesktop({
            title: `${conversation.customer.name} is waiting`,
            body: conversation.lastMessage?.body,
            conversationId: conversation.id,
            open,
          });
        }
      },
      'notification:new'(notification) {
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
        notifyDesktop({ ...notification, open });
      },
      presence({ userId, online }) {
        setPresence((known) => ({ ...known, [userId]: online }));
      },
    };
    Object.entries(on).forEach(([event, listener]) => socket.on(event, listener));
    socket.connect();
    return () => {
      clearTimeout(reconnectTimer);
      Object.entries(on).forEach(([event, listener]) => socket.off(event, listener));
      socket.disconnect();
    };
  }, [socket, outbox, queryClient, navigate, home, staff, user.id]);

  const value = useMemo(
    () => ({ socket, ask, outbox, status, presence }),
    [socket, ask, outbox, status, presence],
  );
  return <RealtimeContext value={value}>{children}</RealtimeContext>;
}
