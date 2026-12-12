import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TriageAnswers } from './types';
import { ApiError, http, REQUEST_TIMEOUT_MS, WAKE_REQUEST_TIMEOUT_MS } from './client';
import { getAccessToken, onUnauthorized, setTokens } from './tokenStore';

/** A fetch mock that only ever rejects, the way a real fetch does when its AbortSignal fires. */
function hangingFetch(): (input: unknown, init?: RequestInit) => Promise<Response> {
  return (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'));
      });
    });
}

function okJsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.stubEnv('VITE_USE_MOCK', 'false');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  // Defense in depth: a test whose assertions fail before reaching its own `useRealTimers()`
  // call must not leave fake timers active for every later test in this file.
  vi.useRealTimers();
});

describe('client.ts real-mode fetch behavior', () => {
  it('attaches the Authorization header when a token is present', async () => {
    setTokens({ accessToken: 'tok123', refreshToken: 'r' });
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(okJsonResponse({}));
    await http('/whatever');
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok123' });
  });

  it('does not throw on a 204 No Content response', async () => {
    setTokens({ accessToken: 'tok123', refreshToken: 'r' });
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    await expect(http('/whatever')).resolves.toBeUndefined();
  });

  it('deleteFeverLogEntry resolves with the entryId despite the backend\'s empty 204 body', async () => {
    vi.resetModules();
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    const { api } = await import('./client');
    await expect(api.deleteFeverLogEntry('entry-1')).resolves.toEqual({ entryId: 'entry-1' });
  });

  it('clears tokens and notifies unauthorized handlers on a 401', async () => {
    setTokens({ accessToken: 'tok123', refreshToken: 'r' });
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 401 }));
    const handler = vi.fn();
    onUnauthorized(handler);
    await expect(http('/whatever')).rejects.toBeInstanceOf(ApiError);
    expect(getAccessToken()).toBeNull();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('rejects instead of hanging forever when fetch never settles', async () => {
    vi.useFakeTimers();
    // A real fetch rejects when its AbortSignal fires; a bare never-resolving Promise would not,
    // so this mock honors the signal the way the real implementation does. This is the server's
    // first request in this suite's shared module instance (earlier tests already got a real
    // response), so it's retried three times total at REQUEST_TIMEOUT_MS each, not WAKE_REQUEST_TIMEOUT_MS.
    vi.spyOn(global, 'fetch').mockImplementation(hangingFetch());
    const promise = http('/whatever');
    const assertion = expect(promise).rejects.toThrow();
    await vi.advanceTimersByTimeAsync((REQUEST_TIMEOUT_MS + 1000) * 3);
    await assertion;
    vi.useRealTimers();
  }, 15_000);

  it('retries a failed GET up to twice before succeeding', async () => {
    vi.resetModules();
    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockRejectedValueOnce(new TypeError('network error'))
      .mockRejectedValueOnce(new TypeError('network error'))
      .mockResolvedValueOnce(okJsonResponse({ ok: true }));
    const { http: freshHttp } = await import('./client');
    await expect(freshHttp('/whatever')).resolves.toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('gives up after a GET fails three times in a row', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockRejectedValue(new TypeError('network error'));
    const { http: freshHttp } = await import('./client');
    await expect(freshHttp('/whatever')).rejects.toThrow();
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it('does not retry a mutation (send/PATCH) on failure -- only GET is safe to repeat', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockRejectedValue(new TypeError('network error'));
    const { api } = await import('./client');
    await expect(
      api.updateProfile({
        name: 'Rafi',
        email: 'rafi@example.com',
        phone: '01700000000',
        divisionId: 'dhaka',
        districtId: 'dhaka-metro',
      }),
    ).rejects.toThrow();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("waits up to WAKE_REQUEST_TIMEOUT_MS, not the shorter steady-state timeout, on a module's first request", async () => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.spyOn(global, 'fetch').mockImplementation(hangingFetch());
    const { http: freshHttp } = await import('./client');
    let settled = false;
    void freshHttp('/whatever').catch(() => {
      settled = true;
    });
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS + 1000);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(3 * (WAKE_REQUEST_TIMEOUT_MS + 1000));
    expect(settled).toBe(true);
    vi.useRealTimers();
  }, 15_000);

  it('refreshes the access token on a 401 and retries the original GET with it', async () => {
    vi.resetModules();
    const tokenStore = await import('./tokenStore');
    tokenStore.setTokens({ accessToken: 'expired', refreshToken: 'refresh-1' });
    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(okJsonResponse({ accessToken: 'fresh-token' }))
      .mockResolvedValueOnce(okJsonResponse({ ok: true }));
    const { http: freshHttp } = await import('./client');
    await expect(freshHttp('/whatever')).resolves.toEqual({ ok: true });
    expect(fetchSpy.mock.calls[1]![0]).toContain('/auth/refresh');
    const retryInit = fetchSpy.mock.calls[2]![1] as RequestInit;
    expect(retryInit.headers).toMatchObject({ Authorization: 'Bearer fresh-token' });
    expect(tokenStore.getAccessToken()).toBe('fresh-token');
  });

  it('falls back to clearing tokens (and sending the user to login) when the refresh itself fails', async () => {
    vi.resetModules();
    const tokenStore = await import('./tokenStore');
    tokenStore.setTokens({ accessToken: 'expired', refreshToken: 'refresh-1' });
    const handler = vi.fn();
    tokenStore.onUnauthorized(handler);
    vi.spyOn(global, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    const { ApiError: FreshApiError, http: freshHttp } = await import('./client');
    await expect(freshHttp('/whatever')).rejects.toBeInstanceOf(FreshApiError);
    expect(tokenStore.getAccessToken()).toBeNull();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('does not attempt a refresh when there is no refresh token to use', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 401 }));
    const { ApiError: FreshApiError, http: freshHttp } = await import('./client');
    await expect(freshHttp('/whatever')).rejects.toBeInstanceOf(FreshApiError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('warmUpServer pings /health once in real mode, without throwing', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
    const { warmUpServer } = await import('./client');
    expect(() => warmUpServer()).not.toThrow();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy.mock.calls[0]![0]).toContain('/health');
  });

  it('warmUpServer does nothing in mock mode', async () => {
    vi.stubEnv('VITE_USE_MOCK', 'true');
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch');
    const { warmUpServer } = await import('./client');
    warmUpServer();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('users/me wiring', () => {
  const profileReadFixture = {
    userId: 'u1',
    name: { en: 'Rafi', bn: 'রাফি' },
    email: 'rafi@example.com',
    phone: '01700000000',
    role: 'citizen',
    divisionId: 'dhaka',
    districtId: 'dhaka-metro',
    alertDivisions: [],
    language: 'en',
  };

  it('getCurrentUser maps ProfileRead to User, defaulting notificationPrefs', async () => {
    vi.resetModules();
    vi.spyOn(global, 'fetch').mockResolvedValue(okJsonResponse(profileReadFixture));
    const { api } = await import('./client');
    const user = await api.getCurrentUser();
    expect(user.notificationPrefs).toEqual({
      appointmentReminders: true,
      donorRequests: true,
      reportUpdates: true,
    });
    expect(user.email).toBe(profileReadFixture.email);
  });

  it('updateProfile sends nameEn/nameBn (both = input.name) and no email field, via PATCH', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(okJsonResponse(profileReadFixture));
    const { api } = await import('./client');
    await api.updateProfile({
      name: 'Rafi',
      email: 'ignored@x.com',
      phone: '01700000000',
      divisionId: 'dhaka',
      districtId: 'dhaka-metro',
    });
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.method).toBe('PATCH');
    const body = JSON.parse(init.body as string);
    expect(body).toMatchObject({ nameEn: 'Rafi', nameBn: 'Rafi' });
    expect(body.email).toBeUndefined();
  });
});

describe('hospitals wiring', () => {
  const hospitalListItemFixture = {
    hospitalId: 'h-1',
    name: { en: 'Dhaka Care Hospital', bn: 'ঢাকা কেয়ার হাসপাতাল' },
    type: 'private',
    divisionId: 'dhaka',
    districtId: 'gazipur',
    address: { en: '123 Main Rd', bn: '১২৩ মেইন রোড' },
    phone: '+8801700000000',
    location: [23.81, 90.41],
    hasEmergency: true,
    beds: {
      hospitalId: 'h-1',
      generalTotal: 50,
      generalAvailable: 10,
      icuTotal: 5,
      icuAvailable: 1,
      updatedAt: '2026-11-01T00:00:00Z',
    },
    isStale: false,
    nearbyDistrict: false,
  };

  it('maps a backend HospitalListResponse into HospitalSummary[], resolving the district name', async () => {
    vi.resetModules();
    vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({ items: [hospitalListItemFixture], total: 1, page: 1, pageSize: 20 }),
    );
    const { api } = await import('./client');
    const list = await api.getHospitals();
    expect(list).toEqual([
      {
        hospital: {
          hospitalId: 'h-1',
          name: hospitalListItemFixture.name,
          type: 'private',
          divisionId: 'dhaka',
          districtId: 'gazipur',
          district: { en: 'Gazipur', bn: 'গাজীপুর' },
          address: hospitalListItemFixture.address,
          phone: '+8801700000000',
          location: [23.81, 90.41],
          hasEmergency: true,
        },
        beds: hospitalListItemFixture.beds,
      },
    ]);
  });

  it('maps beds: null to a zeroed, stale BedAvailability instead of crashing', async () => {
    vi.resetModules();
    vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({ ...hospitalListItemFixture, beds: null }),
    );
    const { api } = await import('./client');
    const result = await api.getHospital('h-1');
    expect(result!.beds).toEqual({
      hospitalId: 'h-1',
      generalTotal: 0,
      generalAvailable: 0,
      icuTotal: 0,
      icuAvailable: 0,
      updatedAt: expect.any(String),
    });
  });

  it('resolves getHospital to null on a 404 instead of throwing', async () => {
    vi.resetModules();
    vi.spyOn(global, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
    const { api } = await import('./client');
    await expect(api.getHospital('missing')).resolves.toBeNull();
  });

  it('getHospitals requests the backend max page size, not the 20-item default', async () => {
    // The backend defaults to pageSize=20 but seeds 25 hospitals; without this, 5 are missing.
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({ items: [], total: 25, page: 1, pageSize: 100 }),
    );
    const { api } = await import('./client');
    await api.getHospitals();
    expect(fetchSpy.mock.calls[0]![0]).toContain('pageSize=100');
  });

  it('getDivisions and getDoctors stay on mock even when USE_MOCK is false', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch');
    const { api } = await import('./client');
    await api.getDivisions();
    await api.getDoctors('h-1');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('normalizes a real backend district id to the mock equivalent (prefix stripped, alias applied)', async () => {
    // Confirmed against the real backend (backend/app/seed/data.py): districts are keyed
    // "{prefix}-{slug}" where prefix is a 3-letter division abbreviation (dhaka is the lone
    // exception, using the full divisionId) -- e.g. "ctg-coxsbazar", "dhaka-dhaka" -- and some
    // slugs are spelled differently than the mock's ("coxsbazar" vs "coxs-bazar").
    vi.resetModules();
    vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({
        ...hospitalListItemFixture,
        divisionId: 'chattogram',
        districtId: 'ctg-coxsbazar',
      }),
    );
    const { api } = await import('./client');
    const result = await api.getHospital('h-1');
    expect(result!.hospital.districtId).toBe('coxs-bazar');
    expect(result!.hospital.district).toEqual({ en: "Cox's Bazar", bn: 'কক্সবাজার' });
  });

  it('humanizes a real backend district id the mock has no equivalent for', async () => {
    // "feni" is seeded on the real backend (ctg-feni) but not in the mock's smaller district
    // list, so there is no real name to show -- humanize the slug instead of a raw id.
    vi.resetModules();
    vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({
        ...hospitalListItemFixture,
        divisionId: 'chattogram',
        districtId: 'ctg-feni',
      }),
    );
    const { api } = await import('./client');
    const result = await api.getHospital('h-1');
    expect(result!.hospital.districtId).toBe('feni');
    expect(result!.hospital.district).toEqual({ en: 'Feni', bn: 'Feni' });
  });
});

describe('fever log and checklist paths', () => {
  it('fever log calls hit /feverlogs, not /me/fever-log', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(okJsonResponse([]));
    const { api } = await import('./client');
    await api.getFeverLog();
    expect(fetchSpy.mock.calls[0]![0]).toContain('/feverlogs');
  });

  it('checklist calls hit /checklist/me, not /me/prevention-checklist', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({ checked: [], updatedAt: null }),
    );
    const { api } = await import('./client');
    await api.getChecklist();
    expect(fetchSpy.mock.calls[0]![0]).toContain('/checklist/me');
  });
});

describe('triage wiring', () => {
  const sampleAnswers: TriageAnswers = {
    disease: 'dengue',
    ageGroup: 'adult',
    feverDays: 'threeToFive',
    symptoms: ['headache'],
    warningSigns: [],
    riskFactors: [],
  };

  it('posts only the answers (not the client-computed outcome) to /triage/assess', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({
        outcome: 'doctor',
        ruleId: 'r1',
        reasons: [],
        nextSteps: [],
        disclaimer: { en: '', bn: '' },
        saved: true,
      }),
    );
    const { api } = await import('./client');
    await api.saveTriageResult('doctor', sampleAnswers);
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect(body).toEqual({
      disease: sampleAnswers.disease,
      ageGroup: sampleAnswers.ageGroup,
      feverDays: sampleAnswers.feverDays,
      symptoms: sampleAnswers.symptoms,
      warningSigns: sampleAnswers.warningSigns,
      riskFactors: sampleAnswers.riskFactors,
    });
  });

  it('synthesizes a TriageResult from the assess response for the query cache', async () => {
    vi.resetModules();
    vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({
        outcome: 'monitor',
        ruleId: null,
        reasons: [],
        nextSteps: [],
        disclaimer: { en: '', bn: '' },
        saved: true,
      }),
    );
    const { api } = await import('./client');
    const result = await api.saveTriageResult('monitor', sampleAnswers);
    expect(result).toMatchObject({ outcome: 'monitor', answers: sampleAnswers });
    expect(result.resultId).toBeTruthy();
  });

  it('getLastTriageResult stays on mock even when USE_MOCK is false', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch');
    const { api } = await import('./client');
    await api.getLastTriageResult();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('endpoints with no backend route stay on mock', () => {
  it('never touch fetch when USE_MOCK is false', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch');
    const { api } = await import('./client');
    // allSettled: some mock calls use seeded demo state unrelated to this test (e.g. booking a
    // slot that isn't actually free) and may reject on their own business logic -- that's fine,
    // this test only cares that none of them ever reached fetch.
    await Promise.allSettled([
      api.getBedSummary('dhaka'),
      api.getCaseTrend('dhaka', 'weekly'),
      api.getDivisionDrivers('dhaka'),
      api.getPreventionTip(),
      api.getNotifications(),
      api.setAlertSubscription('dhaka', true),
      api.getNextAppointment(),
      api.getAppointments(),
      api.bookAppointment('slot-1', 'Rafi'),
      api.cancelAppointment('appt-1'),
      api.rescheduleAppointment('appt-1', 'slot-2'),
      api.getLabs(),
      api.sendChatMessage('hello', { divisionId: 'dhaka', uiLang: 'en' }),
      api.getChatHistory(),
      api.saveChatHistory([]),
      api.clearChatHistory(),
      api.sendChatFeedback('msg-1', 'up'),
      api.getDonors(),
      api.getMyDonorProfile(),
      api.saveDonorProfile({
        bloodGroup: 'O+',
        donationType: 'whole_blood',
        districtId: 'gazipur',
        lastDonationDate: null,
        phone: '01700000000',
        shareAfterAccept: true,
      }),
      api.setDonorAvailability(true),
      api.getMyDonorRequests(),
      api.createDonorRequest({
        donorId: 'd-1',
        patientBloodGroup: 'O+',
        hospitalId: 'h-1',
        unitsNeeded: 1,
        neededBy: '2026-12-01T00:00:00Z',
        contactPhone: '01700000000',
        note: '',
      }),
      api.markDonorRequestFulfilled('req-1'),
      api.getDonorInbox(),
      api.respondToDonorRequest('req-1', true),
      api.reportDonorMisuse('req-1', 'spam', ''),
      api.getMyBreedingReports(),
      api.createBreedingReport({
        photoUrl: null,
        location: [23.81, 90.41],
        areaName: 'Area',
        siteType: 'drain',
        note: '',
      }),
      api.changePassword({ currentPassword: 'a', newPassword: 'b' }),
      api.updateNotificationPrefs({
        appointmentReminders: true,
        donorRequests: true,
        reportUpdates: true,
      }),
    ]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('district ids are mock-only, never sent to the backend', () => {
  // Mock-sourced districtIds (e.g. 'gazipur') don't exist in the backend's District table,
  // which keys districts as '{divisionId}-{slug}' (e.g. 'dhaka-gazipur') with a different,
  // larger set per division -- sending one causes a 422 "Invalid reference data". DivisionId
  // does match the backend 1:1, so it's still sent.

  it('register omits districtId but keeps divisionId', async () => {
    vi.resetModules();
    const fetchSpy = vi
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(okJsonResponse({}))
      .mockResolvedValueOnce(
        okJsonResponse({ accessToken: 'a', refreshToken: 'r', tokenType: 'bearer' }),
      )
      .mockResolvedValueOnce(
        okJsonResponse({
          userId: 'u1',
          name: { en: 'Rafi', bn: 'রাফি' },
          email: 'rafi@example.com',
          phone: '01700000000',
          role: 'citizen',
          divisionId: 'dhaka',
          districtId: null,
          alertDivisions: [],
          language: 'en',
        }),
      );
    const { api } = await import('./client');
    await api.register({
      name: 'Rafi',
      email: 'rafi@example.com',
      password: 'longenough1',
      divisionId: 'dhaka',
      districtId: 'gazipur',
      language: 'en',
    });
    const registerCall = fetchSpy.mock.calls[0]!;
    const body = JSON.parse((registerCall[1] as RequestInit).body as string);
    expect(body.divisionId).toBe('dhaka');
    expect(body.districtId).toBeUndefined();
  });

  it('updateProfile omits districtId but keeps divisionId', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({
        userId: 'u1',
        name: { en: 'Rafi', bn: 'রাফি' },
        email: 'rafi@example.com',
        phone: '01700000000',
        role: 'citizen',
        divisionId: 'dhaka',
        districtId: null,
        alertDivisions: [],
        language: 'en',
      }),
    );
    const { api } = await import('./client');
    await api.updateProfile({
      name: 'Rafi',
      email: 'rafi@example.com',
      phone: '01700000000',
      divisionId: 'dhaka',
      districtId: 'gazipur',
    });
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    const body = JSON.parse(init.body as string);
    expect(body.divisionId).toBe('dhaka');
    expect(body.districtId).toBeUndefined();
  });
});

describe('lab reports wiring', () => {
  it('uploads a report via multipart form data, not JSON', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({
        reportId: 'r1', testDate: '2026-11-20', labName: 'L', originalFilename: 'a.png',
        contentType: 'image/png', sizeBytes: 10, createdAt: '2026-11-20T00:00:00Z', values: [],
      }),
    );
    const { api } = await import('./client');
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    await api.uploadLabReport(file, '2026-11-20', 'L');
    const init = fetchSpy.mock.calls[0]![1] as RequestInit;
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });
});
