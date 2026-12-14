import { useCallback, useEffect, useRef, useState } from 'react';
import { useRealtime } from './RealtimeContext';

const REPEAT_MS = 2500;
const FORGET_MS = 5000;

// Who else is typing in this conversation.
export function useTypingPeople(conversationId) {
  const { socket } = useRealtime();
  const [people, setPeople] = useState({});

  useEffect(() => {
    const timers = new Map();
    const forget = (userId) => setPeople(({ [userId]: _gone, ...rest }) => rest);
    const onTyping = (event) => {
      if (event.conversationId !== conversationId) return;
      clearTimeout(timers.get(event.user.id));
      if (!event.typing) return forget(event.user.id);
      setPeople((known) => ({ ...known, [event.user.id]: event.user.name }));
      // In case "stopped typing" never arrives.
      timers.set(event.user.id, setTimeout(() => forget(event.user.id), FORGET_MS));
    };
    const onMessage = (message) => forget(message.sender.id);
    socket.on('typing', onTyping);
    socket.on('message:new', onMessage);
    return () => {
      socket.off('typing', onTyping);
      socket.off('message:new', onMessage);
      timers.forEach(clearTimeout);
    };
  }, [socket, conversationId]);

  return Object.values(people);
}

// Tells the others, at most every few seconds.
export function useAnnounceTyping(conversationId) {
  const { socket } = useRealtime();
  const lastSent = useRef(0);

  return useCallback(
    (typing) => {
      const now = Date.now();
      if (typing ? now - lastSent.current < REPEAT_MS : lastSent.current === 0) return;
      lastSent.current = typing ? now : 0;
      if (socket.connected) socket.emit('typing', { conversationId, typing });
    },
    [socket, conversationId],
  );
}
