import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { inputClass } from '../../components/ui';
import { api } from '../../lib/api';
import { local } from '../../lib/storage';

const CHOICE = 'inbox:website';

// Agents often look after one website only, so the choice stays after a reload.
export function useWebsiteChoice() {
  const [websiteId, setWebsiteId] = useState(() => local.get(CHOICE) ?? '');
  const choose = (value) => {
    local.set(CHOICE, value);
    setWebsiteId(value);
  };
  return [websiteId, choose];
}

export function WebsiteFilter({ value, onChange, className = '' }) {
  const { data: websites } = useQuery({
    queryKey: ['websites'],
    queryFn: () => api.get('/conversations/websites'),
    staleTime: 60_000,
  });
  // A choice that is remembered is always shown, or nobody could undo it.
  if (!websites?.length && !value) return null;
  return (
    <select
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label="Website"
      className={`${inputClass} ${className}`}
    >
      <option value="">All websites</option>
      {websites?.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
      <option value="none">Directly in Baatein</option>
    </select>
  );
}
