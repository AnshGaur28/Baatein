import { Suspense } from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { PageBoundary } from '../components/PageBoundary';
import { lazyPage, loadPage } from './lazyPage';

const gone = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));

beforeEach(() => window.sessionStorage.clear());

test('a tab from before a release loads again, but only once', async () => {
  const reload = vi.fn();
  loadPage(gone, reload);
  await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  await expect(loadPage(gone, reload)).rejects.toThrow('dynamically imported');
  expect(reload).toHaveBeenCalledOnce();
});

test('nothing reloads while offline, and the page says what is wrong', async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Page = lazyPage(gone, 'Page');
  render(
    <PageBoundary>
      <Suspense fallback="Loading">
        <Page />
      </Suspense>
    </PageBoundary>,
  );
  expect(await screen.findByRole('alert')).toHaveTextContent('could not be opened');
  expect(screen.getByRole('button', { name: 'Try again' })).toBeVisible();
});
