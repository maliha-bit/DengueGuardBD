import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { warmUpServer } from '@/api/client';
import { AppProviders } from '@/app/providers';
import { router } from '@/app/router';
import { i18nReady } from '@/lib/i18n';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');

// Fire-and-forget: Render's free instance can take up to ~60s to wake from an idle sleep, so
// ping it as soon as the app loads instead of waiting for the user's first real request to do it.
warmUpServer();

// Wait for the saved language (Bangla loads on demand) so text never flashes in English.
void i18nReady.finally(() =>
  createRoot(root).render(
    <StrictMode>
      <AppProviders>
        <RouterProvider router={router} future={{ v7_startTransition: true }} />
      </AppProviders>
    </StrictMode>,
  ),
);
