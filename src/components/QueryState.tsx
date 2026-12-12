import { useEffect, useState, type ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ErrorState } from '@/components/ui';
import { cn } from '@/lib/cn';

export interface QueryStateProps<T> {
  query: UseQueryResult<T>;
  /** Loading skeleton (NFR28). */
  skeleton: ReactNode;
  /** Shown when isEmpty returns true (NFR28). */
  empty: ReactNode;
  isEmpty?: (data: NonNullable<T>) => boolean;
  compact?: boolean;
  onDark?: boolean;
  children: (data: NonNullable<T>) => ReactNode;
}

/** How long a request stays pending before we explain the Render free-tier wake-up delay. */
const WAKING_HINT_DELAY_MS = 4_000;

/** True once `pending` has stayed true for WAKING_HINT_DELAY_MS straight. */
function useWakingHint(pending: boolean): boolean {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!pending) {
      setShow(false);
      return;
    }
    const timer = setTimeout(() => setShow(true), WAKING_HINT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [pending]);
  return show;
}

/** Renders loading / error (with Retry) / empty / data for one query. */
export function QueryState<T>({
  query,
  skeleton,
  empty,
  isEmpty,
  compact,
  onDark,
  children,
}: QueryStateProps<T>) {
  const { t } = useTranslation();
  const showWakingHint = useWakingHint(query.isPending);
  if (query.isPending) {
    return (
      <>
        {skeleton}
        {showWakingHint && (
          <p
            className={cn(
              'mt-2 text-center text-sm',
              onDark ? 'text-white/70' : 'text-brand-muted',
            )}
          >
            {t('states.wakingServer')}
          </p>
        )}
      </>
    );
  }
  if (query.isError) {
    return (
      <ErrorState
        compact={compact}
        onDark={onDark}
        retrying={query.isFetching}
        onRetry={() => void query.refetch()}
      />
    );
  }
  const data = query.data;
  if (data === null || data === undefined || isEmpty?.(data)) return <>{empty}</>;
  return <>{children(data)}</>;
}
