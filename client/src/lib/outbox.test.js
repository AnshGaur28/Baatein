import { describe, expect, test, vi } from 'vitest';
import { createOutbox } from './outbox';

function setup(overrides = {}) {
  const connection = { up: true };
  const deliver = vi.fn(async (payload) => ({ message: { id: '1', ...payload } }));
  const onSent = vi.fn();
  const upload = vi.fn(async () => 'file-1');
  const outbox = createOutbox({ isConnected: () => connection.up, deliver, onSent, upload, ...overrides });
  return { connection, deliver, onSent, upload, outbox };
}
const text = (body) => ({ conversationId: 'c', kind: 'text', body });

describe('outbox', () => {
  test('a sent message leaves the outbox', async () => {
    const { outbox, onSent } = setup();
    const sent = outbox.add(text('hello'));
    expect(outbox.getSnapshot()).toMatchObject([{ body: 'hello', status: 'sending' }]);
    await sent;
    expect(outbox.getSnapshot()).toEqual([]);
    expect(onSent).toHaveBeenCalledOnce();
  });

  test('messages written offline are sent in order after reconnecting', async () => {
    const { outbox, connection, deliver } = setup();
    connection.up = false;
    await outbox.add(text('one'));
    await outbox.add(text('two'));
    expect(outbox.getSnapshot().map((entry) => entry.status)).toEqual(['waiting', 'waiting']);
    expect(deliver).not.toHaveBeenCalled();

    connection.up = true;
    outbox.sendWaiting();
    await vi.waitFor(() => expect(outbox.getSnapshot()).toEqual([]));
    expect(deliver.mock.calls.map(([payload]) => payload.body)).toEqual(['one', 'two']);
  });

  test('a retry keeps the id, so the server can tell it is the same message', async () => {
    const deliver = vi
      .fn()
      .mockRejectedValueOnce(new Error('Too fast'))
      .mockResolvedValueOnce({ message: { id: '1' } });
    const { outbox } = setup({ deliver });
    await outbox.add(text('hello'));
    const [failed] = outbox.getSnapshot();
    expect(failed).toMatchObject({ status: 'failed', error: 'Too fast' });

    await outbox.retry(failed.clientId);
    expect(deliver.mock.calls[0][0].clientId).toBe(deliver.mock.calls[1][0].clientId);
    expect(outbox.getSnapshot()).toEqual([]);
  });

  test('a file is uploaded once, even when sending the message fails', async () => {
    const deliver = vi.fn().mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce({ message: { id: '1' } });
    const { outbox, upload } = setup({ deliver });
    await outbox.add({ conversationId: 'c', kind: 'file', source: { name: 'a.pdf' } });
    await outbox.retry(outbox.getSnapshot()[0].clientId);
    expect(upload).toHaveBeenCalledOnce();
    expect(deliver.mock.calls[1][0]).toMatchObject({ kind: 'file', fileId: 'file-1' });
  });
});
