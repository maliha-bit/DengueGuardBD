import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DonorProfile, User } from './types';

const realUser: User = {
  userId: 'real-u1',
  name: { en: 'Real User', bn: 'রিয়েল ইউজার' },
  role: 'citizen',
  divisionId: 'dhaka',
  districtId: 'dhaka',
  email: 'real@example.com',
  phone: '01700000000',
  language: 'en',
  alertDivisions: [],
  notificationPrefs: {
    appointmentReminders: false,
    donorRequests: false,
    reportUpdates: false,
  },
};

const mockDemoUser: User = {
  ...realUser,
  userId: 'demo-citizen',
  name: { en: 'Demo Citizen', bn: 'ডেমো নাগরিক' },
};

const mockDonorProfile: DonorProfile = {
  donorId: 'demo-donor',
  userId: 'demo-donor-user',
  name: { en: 'Demo Donor', bn: 'ডেমো দাতা' },
  bloodGroup: 'O+',
  donationType: 'whole_blood',
  divisionId: 'dhaka',
  districtId: 'dhaka',
  district: { en: 'Dhaka', bn: 'ঢাকা' },
  lastDonationDate: null,
  phone: '01700000001',
  shareAfterAccept: true,
  available: true,
  lastActiveAt: '2026-01-01T00:00:00Z',
};

beforeEach(() => {
  vi.stubEnv('VITE_USE_MOCK', 'false');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function wrapperFor(queryClient: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe('mock-pinned mutations never overwrite the real cached user in real mode', () => {
  it('useAlertSubscription', async () => {
    vi.resetModules();
    const clientModule = await import('./client');
    vi.spyOn(clientModule.api, 'setAlertSubscription').mockResolvedValue(mockDemoUser);
    const { useAlertSubscription, queryKeys } = await import('./queries');

    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.me, realUser);
    const { result } = renderHook(() => useAlertSubscription(), {
      wrapper: wrapperFor(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({ divisionId: 'dhaka', enabled: true });
    });

    expect(queryClient.getQueryData(queryKeys.me)).toEqual(realUser);
  });

  it('useUpdateNotificationPrefs', async () => {
    vi.resetModules();
    const clientModule = await import('./client');
    vi.spyOn(clientModule.api, 'updateNotificationPrefs').mockResolvedValue(mockDemoUser);
    const { useUpdateNotificationPrefs, queryKeys } = await import('./queries');

    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.me, realUser);
    const { result } = renderHook(() => useUpdateNotificationPrefs(), {
      wrapper: wrapperFor(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        appointmentReminders: true,
        donorRequests: true,
        reportUpdates: true,
      });
    });

    expect(queryClient.getQueryData(queryKeys.me)).toEqual(realUser);
  });

  it('useSaveDonorProfile', async () => {
    vi.resetModules();
    const clientModule = await import('./client');
    vi.spyOn(clientModule.api, 'saveDonorProfile').mockResolvedValue(mockDonorProfile);
    const { useSaveDonorProfile, queryKeys } = await import('./queries');

    const queryClient = new QueryClient();
    queryClient.setQueryData(queryKeys.me, realUser);
    const { result } = renderHook(() => useSaveDonorProfile(), {
      wrapper: wrapperFor(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        bloodGroup: 'O+',
        donationType: 'whole_blood',
        districtId: 'dhaka',
        lastDonationDate: null,
        phone: '01700000000',
        shareAfterAccept: true,
      });
    });

    expect(queryClient.getQueryData(queryKeys.me)).toEqual(realUser);
  });
});
