import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { Widget } from './Widget';
import { createQueryClient } from '../../lib/queryClient';
import '../../index.css';

const websiteKey = new URLSearchParams(window.location.search).get('key') ?? '';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <QueryClientProvider client={createQueryClient()}>
      <Widget websiteKey={websiteKey} />
    </QueryClientProvider>
  </StrictMode>,
);
