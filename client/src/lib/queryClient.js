import { QueryClient } from '@tanstack/react-query';

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 5000,
        // Only worth repeating when the server was not reached or broke.
        retry: (failures, error) => failures < 2 && (error.status === 0 || error.status >= 500),
      },
    },
  });
