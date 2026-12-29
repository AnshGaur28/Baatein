import { readFileSync } from 'node:fs';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { connectToHost, tellHost } from './host';
import { CompaniesPage } from '../admin/CompaniesPage';
import { WebsitesPage } from '../admin/WebsitesPage';
import { AuthContext } from '../auth/AuthContext';
import { textOn } from '../../lib/colour';
import { createQueryClient } from '../../lib/queryClient';

const SERVER = 'https://chat.example';
const loader = readFileSync('public/widget.js', 'utf8');
const settings = { name: 'Shop', colour: '#b4441e', greeting: 'Hi', position: 'right' };
const json = (status, body) => new Response(JSON.stringify(body), { status });
const post = (data, { origin, source }) => window.dispatchEvent(new MessageEvent('message', { data, origin, source }));

const renderPage = (page, user) =>
  render(
    <AuthContext.Provider value={{ user }}>
      <QueryClientProvider client={createQueryClient()}>
        <MemoryRouter>{page}</MemoryRouter>
      </QueryClientProvider>
    </AuthContext.Provider>,
  );

describe('the script on the website', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    window.localStorage.clear();
    delete window.Baatein;
    vi.spyOn(window, 'fetch').mockImplementation(async () => json(200, settings));
  });

  async function load() {
    const script = Object.assign(document.createElement('script'), { src: `${SERVER}/widget.js` });
    script.dataset.website = 'key';
    vi.spyOn(document, 'currentScript', 'get').mockReturnValue(script);
    new Function(loader)();
    const host = await waitFor(() => {
      const found = [...document.body.children].find((element) => element.shadowRoot);
      expect(found).toBeTruthy();
      return found;
    });
    const [frame, button, badge] = ['iframe', 'button', '.badge'].map((item) => host.shadowRoot.querySelector(item));
    // Asked for each time, because the frame gets a new window with its address.
    const sent = () => vi.spyOn(frame.contentWindow, 'postMessage').mockImplementation(() => {});
    const say = (type, data, from = {}) => {
      sent();
      post({ baatein: type, ...data }, { origin: SERVER, source: frame.contentWindow, ...from });
    };
    return { host, frame, button, badge, say, last: () => sent().mock.lastCall };
  }
  const saved = () => JSON.parse(window.localStorage.getItem('baatein:key'));

  test('loads the chat only when it is needed', async () => {
    const { frame, button } = await load();
    expect(frame.getAttribute('src')).toBeNull();
    button.click();
    expect(frame.src).toBe(`${SERVER}/widget?key=key`);
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  test('remembers a visitor and shows waiting answers', async () => {
    window.localStorage.setItem('baatein:key', JSON.stringify({ token: 't1', identified: false }));
    const { frame, badge, say, last } = await load();
    expect(frame.src).not.toBe('');
    say('ready');
    expect(last()).toEqual([expect.objectContaining({ baatein: 'start', token: 't1', open: false }), SERVER]);
    say('unread', { count: 2 });
    expect(badge).toHaveTextContent('2');
    expect(badge).toBeVisible();
  });

  test('keeps the chat of a signed-in person to themselves', async () => {
    window.localStorage.setItem('baatein:key', JSON.stringify({ token: 't1', identified: true }));
    const { frame, say, last } = await load();
    expect(frame.getAttribute('src')).toBeNull();
    window.Baatein.push(['setUser', 'signed']);
    say('ready');
    expect(last()[0]).toMatchObject({ token: 't1', identity: 'signed' });
    window.Baatein.push(['setUser', null]);
    expect(last()[0].token).toBeUndefined();
    expect(saved()).toBeNull();
  });

  test('signing out on every page keeps the chat of somebody unknown', async () => {
    window.localStorage.setItem('baatein:key', JSON.stringify({ token: 't1', identified: false }));
    window.Baatein = [['setUser', null]];
    await load();
    expect(saved().token).toBe('t1');
  });

  test('forgets the chat of somebody whose login ended before this page', async () => {
    window.localStorage.setItem('baatein:key', JSON.stringify({ token: 't1', identified: true }));
    await load();
    window.Baatein.push(['setUser', null]);
    expect(saved()).toBeNull();
  });

  test('a page can do without the bubble', async () => {
    window.Baatein = [['hide']];
    const { host, button } = await load();
    expect(host).not.toBeVisible();
    window.Baatein.push(['show']);
    expect(host).toBeVisible();

    button.click();
    window.Baatein.push(['hide']);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    window.Baatein.push(['open']);
    expect(host).toBeVisible();
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  test('listens to nobody but the chat', async () => {
    const { say, frame } = await load();
    say('session', { token: 'evil' }, { origin: 'https://evil.example' });
    say('session', { token: 'evil' }, { source: window });
    say('constructor', {});
    expect(saved()).toBeNull();
    say('session', { token: 't2', identified: false }, { source: frame.contentWindow });
    expect(saved().token).toBe('t2');
  });
});

test('the chat only answers websites on the list', () => {
  const sent = vi.spyOn(window.parent, 'postMessage').mockImplementation(() => {});
  const start = vi.fn();
  const stop = connectToHost(['https://shop.example'], { start });
  expect(sent).toHaveBeenLastCalledWith({ baatein: 'ready' }, '*');

  post({ baatein: 'start' }, { origin: 'https://evil.example', source: window });
  tellHost('session', { token: 'secret' });
  expect(start).not.toHaveBeenCalled();
  expect(sent).toHaveBeenCalledTimes(1);

  post({ baatein: 'start' }, { origin: 'https://shop.example', source: window });
  tellHost('session', { token: 'secret' });
  expect(start).toHaveBeenCalledOnce();
  expect(sent).toHaveBeenLastCalledWith({ baatein: 'session', token: 'secret' }, 'https://shop.example');
  stop();
});

test('text stays readable on every colour', () => {
  expect(['#0b5d4b', '#000000', '#ffd400', '#ffffff'].map(textOn)).toEqual(['#ffffff', '#ffffff', '#000000', '#000000']);
});

test('an admin adds a website with several addresses', async () => {
  const website = { ...settings, id: '1', key: 'abc', origins: ['https://a.example'], enabled: true, plan: 'none', planStatus: 'active' };
  let websites = [];
  const fetch = vi.spyOn(window, 'fetch').mockImplementation(async (_url, { method }) => {
    if (method === 'POST') websites = [website];
    return json(200, method === 'POST' ? website : websites);
  });
  renderPage(<WebsitesPage />, { home: true });
  const user = userEvent.setup();
  await user.click(screen.getByRole('button', { name: 'Add a website' }));
  await user.type(await screen.findByLabelText('Name'), 'Shop');
  await user.type(screen.getByLabelText('Addresses'), 'https://a.example{enter}https://b.example');
  await user.click(screen.getByRole('button', { name: 'Save' }));

  expect(await screen.findByLabelText('Snippet for Shop')).toHaveValue(
    `<script async src="${window.location.origin}/widget.js" data-website="abc"></script>`,
  );
  const [, { body }] = fetch.mock.calls.find(([, options]) => options.method === 'POST');
  expect(JSON.parse(body)).toMatchObject({ name: 'Shop', origins: ['https://a.example', 'https://b.example'] });
});

describe('the plan of a website', () => {
  const ended = {
    ...settings,
    id: '1',
    key: 'abc',
    origins: ['https://a.example'],
    enabled: true,
    plan: 'monthly',
    paidUntil: '2026-01-31',
    worksUntil: '2026-02-07',
    planStatus: 'expired',
  };

  test('the company that runs Baatein extends it', async () => {
    let website = ended;
    vi.spyOn(window, 'fetch').mockImplementation(async (url, { method }) => {
      if (method === 'POST') website = { ...website, paidUntil: '2027-01-31', planStatus: 'active' };
      const company = { id: 'c', name: 'Asha Sarees', members: 1, conversations: 2, websites: [website] };
      return json(200, method === 'POST' ? website : [company]);
    });
    renderPage(<CompaniesPage />, { home: true });
    expect(await screen.findByText(/Ended on .*2026/)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Extend by a month' }));
    expect(await screen.findByText(/Monthly\. Paid until .*2027/)).toBeVisible();
    expect(fetch.mock.calls.some(([url]) => url.endsWith('/admin/websites/1/extend'))).toBe(true);
  });

  test('other companies see it but cannot change it', async () => {
    vi.spyOn(window, 'fetch').mockImplementation(async () => json(200, [ended]));
    renderPage(<WebsitesPage />, { home: false });
    expect(await screen.findByText(/^Ended on .*2026/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /plan|extend/i })).toBeNull();
  });
});
