// Messages on their way to the server. They are shown at once, sent in order,
// and wait here while the connection is down. The server knows them by their
// clientId, so sending one again never posts it twice.
export function createOutbox({ isConnected, deliver, upload, onSent }) {
  let entries = [];
  let queue = Promise.resolve();
  const listeners = new Set();

  const set = (next) => {
    entries = next;
    listeners.forEach((listener) => listener());
  };
  const update = (clientId, changes) =>
    set(entries.map((entry) => (entry.clientId === clientId ? { ...entry, ...changes } : entry)));
  const find = (clientId) => entries.find((entry) => entry.clientId === clientId);
  const remove = (clientId) => set(entries.filter((entry) => entry.clientId !== clientId));

  async function attempt(clientId) {
    const entry = find(clientId);
    if (!entry) return;
    if (!isConnected()) {
      update(clientId, { status: 'waiting' });
      return;
    }
    try {
      const { conversationId, kind, body, fileId } = entry;
      const payload = kind === 'file' ? { fileId } : { body };
      const { message } = await deliver({ conversationId, clientId, kind, ...payload });
      onSent(message);
      remove(clientId);
    } catch (error) {
      update(clientId, isConnected() ? { status: 'failed', error: error.message } : { status: 'waiting' });
    }
  }

  async function start(clientId) {
    update(clientId, { status: 'sending', error: null });
    const entry = find(clientId);
    if (entry.kind === 'file' && !entry.fileId) {
      try {
        const fileId = await upload(entry, (progress) => update(clientId, { progress }));
        update(clientId, { fileId });
      } catch (error) {
        update(clientId, { status: 'failed', error: error.message });
        return;
      }
    }
    queue = queue.then(() => attempt(clientId));
    await queue;
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => entries,
    add(entry) {
      const clientId = crypto.randomUUID();
      set([...entries, { ...entry, clientId, createdAt: new Date().toISOString() }]);
      return start(clientId);
    },
    retry: start,
    discard: remove,
    sendWaiting: () => entries.filter((entry) => entry.status === 'waiting').forEach((entry) => start(entry.clientId)),
    clear: () => set([]),
  };
}
