import { useQuery } from '@tanstack/react-query';
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithProviders } from '@/test/render';
import { QueryState } from './QueryState';

function PendingForever() {
  const query = useQuery({
    queryKey: ['pending-forever'],
    queryFn: () => new Promise<string>(() => {}),
  });
  return (
    <QueryState query={query} skeleton={<div>loading-skeleton</div>} empty={<div>empty</div>}>
      {(data) => <div>{data}</div>}
    </QueryState>
  );
}

describe('QueryState', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the skeleton immediately, and the Render wake-up hint only once loading drags on', async () => {
    renderWithProviders(<PendingForever />);
    expect(screen.getByText('loading-skeleton')).toBeInTheDocument();
    expect(screen.queryByText(/Waking up the server/)).not.toBeInTheDocument();

    await act(() => vi.advanceTimersByTimeAsync(4_000));

    expect(screen.getByText('loading-skeleton')).toBeInTheDocument();
    expect(screen.getByText(/Waking up the server/)).toBeInTheDocument();
  });
});
