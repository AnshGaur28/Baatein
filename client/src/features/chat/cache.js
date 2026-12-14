// Keeps the loaded data in step with what the server pushes.
export const messagesKey = (conversationId) => ['messages', conversationId];
export const conversationKey = (conversationId) => ['conversation', conversationId];

export function addMessage(queryClient, message) {
  queryClient.setQueryData(messagesKey(message.conversationId), (data) => {
    if (!data || data.pages.some((page) => page.items.some((item) => item.id === message.id))) return data;
    const [latest, ...older] = data.pages;
    // The server sorts by id as well, so a reload shows the same order.
    const items = [...latest.items, message].sort((a, b) => (a.id < b.id ? -1 : 1));
    return { ...data, pages: [{ ...latest, items }, ...older] };
  });
}

let reloadTimer = null;
export function applyConversation(queryClient, conversation) {
  queryClient.setQueryData(
    conversationKey(conversation.id),
    (known) => known && { ...known, ...conversation },
  );
  // A busy inbox changes many times a second, the lists at most twice.
  reloadTimer ??= setTimeout(() => {
    reloadTimer = null;
    queryClient.invalidateQueries({ queryKey: ['conversations'] });
    queryClient.invalidateQueries({ queryKey: ['counts'] });
  }, 500);
}
