import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';

export const useCounts = () =>
  useQuery({ queryKey: ['counts'], queryFn: () => api.get('/conversations/counts'), staleTime: 30_000 });
