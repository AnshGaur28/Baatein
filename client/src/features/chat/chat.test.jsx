import { QueryClient } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { addMessage, messagesKey } from './cache';
import { checkFile } from './files';
import { MessageText } from './MessageList';
import { scaleFor } from '../admin/DailyChart';

test('links become links, everything else stays text', () => {
  render(<MessageText text={'See https://example.com/a?b=1. <img src=x onerror=alert(1)> javascript:alert(1)'} />);
  const links = screen.getAllByRole('link');
  expect(links).toHaveLength(1);
  expect(links[0]).toHaveAttribute('href', 'https://example.com/a?b=1');
  expect(links[0]).toHaveAttribute('rel', expect.stringContaining('noopener'));
  expect(screen.getByText(/<img src=x/)).toBeInTheDocument();
  expect(document.querySelector('img')).toBeNull();
});

test('a message that arrives twice is shown once, in the order of the server', () => {
  const client = new QueryClient();
  const key = messagesKey('c');
  const message = (id) => ({ id, conversationId: 'c' });
  client.setQueryData(key, { pages: [{ items: [message('1')] }, { items: [message('0')] }], pageParams: [null, '1'] });
  for (const id of ['3', '2', '3', '0']) addMessage(client, message(id));
  expect(client.getQueryData(key).pages.map((page) => page.items.map((item) => item.id))).toEqual([['1', '2', '3'], ['0']]);
});

test('files are checked before uploading', () => {
  const file = (name, size = 1, type = '') => new File([new Uint8Array(size)], name, { type });
  expect(checkFile(file('a.csv', 1, 'application/vnd.ms-excel')).file.type).toBe('text/csv');
  expect(checkFile(file('PHOTO.JPG')).file.type).toBe('image/jpeg');
  expect(checkFile(file('page.html')).error).toMatch(/You can send/);
  expect(checkFile(file('a.pdf', 0)).error).toMatch(/empty/);
  expect(checkFile(file('a.pdf', 10 * 1024 * 1024 + 1)).error).toMatch(/10 MB/);
});

test.each([
  [0, [0, 1, 2]],
  [3, [0, 1, 2, 3]],
  [7, [0, 2, 4, 6, 8]],
  [130, [0, 50, 100, 150]],
  [9000, [0, 3000, 6000, 9000]],
])('the axis of a chart up to %i has round numbers', (highest, ticks) => {
  expect(scaleFor(highest)).toEqual(ticks);
});
