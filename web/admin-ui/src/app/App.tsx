import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { RouterProvider } from 'react-router-dom';
import { AuthProvider } from '../features/auth/AuthProvider';
import { ApiError } from '../shared/api/errors';
import { ApiProvider } from './ApiProvider';
import { createAppRouter } from './router';

function shouldRetry(failureCount: number, error: unknown): boolean {
  // Solo reintenta fallos transitorios (red/5xx); nunca 4xx.
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 2;
}

export function App() {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: shouldRetry, staleTime: 15_000 }, mutations: { retry: false } } }),
  );
  const [router] = useState(createAppRouter);

  return (
    <AuthProvider>
      <ApiProvider>
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={router} />
        </QueryClientProvider>
      </ApiProvider>
    </AuthProvider>
  );
}
