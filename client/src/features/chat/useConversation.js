import { useEffect } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { conversationKey, messagesKey } from './cache';
import { useRealtime } from './RealtimeContext';
import { api } from '../../lib/api';
import { usePageVisible } from '../../lib/hooks';

// Loads a conversation, follows it live and marks it as read while it is on screen.
export function useConversation(id) {
  const { ask, status } = useRealtime();
  const queryClient = useQueryClient();
  const visible = usePageVisible();

  const conversation = useQuery({
    queryKey: conversationKey(id),
    queryFn: () => api.get(`/conversations/${id}`),
  });
  const messages = useInfiniteQuery({
    queryKey: messagesKey(id),
    queryFn: ({ pageParam }) => api.get(`/conversations/${id}/messages${pageParam ? `?before=${pageParam}` : ''}`),
    initialPageParam: null,
    getNextPageParam: (page) => (page.hasMore ? page.items[0].id : undefined),
    select: (data) => data.pages.toReversed().flatMap((page) => page.items),
  });

  const { refetch } = messages;
  useEffect(() => {
    if (status !== 'online') return undefined;
    // Messages that arrived between loading and joining are fetched once more.
    ask('conversation:join', { conversationId: id }).then(
      () => {
        refetch();
        // Those about this conversation are read now.
        queryClient.invalidateQueries({ queryKey: ['notifications'] });
      },
      () => {},
    );
    return () => {
      ask('conversation:leave', { conversationId: id }).catch(() => {});
    };
  }, [ask, status, id, refetch, queryClient]);

  const unread = conversation.data?.unread ?? 0;
  useEffect(() => {
    if (status === 'online' && visible && unread > 0) {
      ask('conversation:read', { conversationId: id }).catch(() => {});
    }
  }, [ask, status, visible, unread, id]);

  return { conversation, messages };
}
