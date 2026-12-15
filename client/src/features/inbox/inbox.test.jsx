import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, test, vi } from 'vitest';
import { useWebsiteChoice, WebsiteFilter } from './WebsiteFilter';
import { createQueryClient } from '../../lib/queryClient';

function Filter() {
  const [websiteId, setWebsiteId] = useWebsiteChoice();
  return (
    <>
      <WebsiteFilter value={websiteId} onChange={setWebsiteId} />
      <output>{websiteId || 'all'}</output>
    </>
  );
}

const show = (websites) => {
  vi.spyOn(window, 'fetch').mockImplementation(async () => new Response(JSON.stringify(websites), { status: 200 }));
  return render(
    <QueryClientProvider client={createQueryClient()}>
      <Filter />
    </QueryClientProvider>,
  );
};

beforeEach(() => window.localStorage.clear());

test('the chosen website is still chosen after a reload', async () => {
  const first = show([{ id: 'abc', name: 'Shop' }]);
  await userEvent.selectOptions(await screen.findByLabelText('Website'), 'Shop');
  first.unmount();

  show([{ id: 'abc', name: 'Shop' }]);
  await screen.findByRole('option', { name: 'Shop' });
  expect(screen.getByLabelText('Website')).toHaveValue('abc');
  expect(screen.getByRole('status')).toHaveTextContent('abc');

  await userEvent.selectOptions(screen.getByLabelText('Website'), 'All websites');
  expect(screen.getByRole('status')).toHaveTextContent('all');
});

test('there is no filter without websites', async () => {
  show([]);
  await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
  expect(screen.queryByLabelText('Website')).toBeNull();
});
