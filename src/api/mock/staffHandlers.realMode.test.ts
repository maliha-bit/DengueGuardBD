/**
 * Live-site bug: in real mode (VITE_USE_MOCK=false) staffHandlers.ts's actorFor() used to check
 * the mock's own fixed demo currentUser (always a citizen) instead of the real signed-in user,
 * so every staff/admin page -- Approvals, Directories, Analytics, Audit trail, Knowledge sources,
 * the authority pages, the lab portal and the hospital portal -- failed with FORBIDDEN for a
 * real admin/staff/authority account. These tests cover a real signed-in user of each staff role
 * successfully loading their pages' mock-pinned endpoints in real mode.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../types';
import { STAFF_HOSPITAL_ID, STAFF_LAB_ID } from './staffStore';

function realUserFixture(overrides: Partial<User>): User {
  return {
    userId: 'real-1',
    name: { en: 'Real User', bn: 'রিয়েল ইউজার' },
    role: 'citizen',
    divisionId: 'dhaka',
    districtId: 'dhaka',
    email: 'real@example.com',
    phone: '01700000000',
    language: 'en',
    alertDivisions: [],
    notificationPrefs: { appointmentReminders: true, donorRequests: true, reportUpdates: true },
    ...overrides,
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv('VITE_USE_MOCK', 'false');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('staffHandlers in real mode: actorFor reads the real signed-in user', () => {
  it('a real admin can load approvals, directories, analytics, audit trail and knowledge sources', async () => {
    vi.resetModules();
    const { setRealUser } = await import('../tokenStore');
    const { staffMockApi: staff } = await import('./staffHandlers');
    setRealUser(realUserFixture({ userId: 'real-admin-1', role: 'admin' }));

    await expect(staff.getSignups()).resolves.toBeInstanceOf(Array);
    await expect(staff.getDirectoryHospitals()).resolves.toBeInstanceOf(Array);
    await expect(staff.getDirectoryLabs()).resolves.toBeInstanceOf(Array);
    await expect(staff.getDirectoryUsers()).resolves.toBeInstanceOf(Array);
    await expect(staff.getDirectoryDonors()).resolves.toBeInstanceOf(Array);
    await expect(staff.getKnowledgeSources()).resolves.toBeInstanceOf(Array);
    await expect(staff.getForecastJobs()).resolves.toBeInstanceOf(Array);
    await expect(staff.getAnalytics()).resolves.not.toBeNull();
    await expect(staff.getAuditTrail()).resolves.toBeInstanceOf(Array);
  });

  it('a real authority user can load the authority reports and prevention-task pages', async () => {
    vi.resetModules();
    const { setRealUser } = await import('../tokenStore');
    const { staffMockApi: staff } = await import('./staffHandlers');
    setRealUser(
      realUserFixture({ userId: 'real-authority-1', role: 'authority', approvalStatus: 'approved' }),
    );

    await expect(staff.getAuthorityReports()).resolves.toBeInstanceOf(Array);
    await expect(staff.getTasks()).resolves.toBeInstanceOf(Array);
  });

  it('a real lab_staff user can load the lab portal', async () => {
    vi.resetModules();
    const { setRealUser } = await import('../tokenStore');
    const { staffMockApi: staff } = await import('./staffHandlers');
    setRealUser(
      realUserFixture({
        userId: 'real-lab-1',
        role: 'lab_staff',
        approvalStatus: 'approved',
        organisationId: STAFF_LAB_ID,
      }),
    );

    await expect(staff.getStaffLab()).resolves.not.toBeNull();
  });

  it('a real hospital_staff user can load the hospital portal', async () => {
    vi.resetModules();
    const { setRealUser } = await import('../tokenStore');
    const { staffMockApi: staff } = await import('./staffHandlers');
    setRealUser(
      realUserFixture({
        userId: 'real-hospital-1',
        role: 'hospital_staff',
        approvalStatus: 'approved',
        organisationId: STAFF_HOSPITAL_ID,
      }),
    );

    await expect(staff.getStaffHospital()).resolves.not.toBeNull();
    await expect(staff.getStaffDoctors()).resolves.toBeInstanceOf(Array);
    await expect(staff.getPublishedSlots()).resolves.toBeInstanceOf(Array);
    await expect(staff.getHospitalAppointments()).resolves.toBeInstanceOf(Array);
  });

  it('a pending (unapproved) real staff account is still rejected with FORBIDDEN', async () => {
    vi.resetModules();
    const { setRealUser } = await import('../tokenStore');
    const { staffMockApi: staff } = await import('./staffHandlers');
    const { isStaffError } = await import('./staffStore');
    setRealUser(
      realUserFixture({
        userId: 'real-hospital-pending',
        role: 'hospital_staff',
        approvalStatus: 'pending',
        organisationId: STAFF_HOSPITAL_ID,
      }),
    );

    const error = await staff.getStaffHospital().catch((e: unknown) => e);
    expect(isStaffError(error) && error.code).toBe('FORBIDDEN');
  });

  it('no signed-in real user at all is rejected with FORBIDDEN, not a crash', async () => {
    vi.resetModules();
    const { staffMockApi: staff } = await import('./staffHandlers');
    const { isStaffError } = await import('./staffStore');

    const error = await staff.getSignups().catch((e: unknown) => e);
    expect(isStaffError(error) && error.code).toBe('FORBIDDEN');
  });
});
