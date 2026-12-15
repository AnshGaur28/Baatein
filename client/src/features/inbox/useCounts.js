import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

export const useCounts = (websiteId = '') =>
  useQuery({
    queryKey: ['counts', websiteId],
    queryFn: () => api.get(`/conversations/counts${websiteId && `?websiteId=${websiteId}`}`),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
