/**
 * Typed API client. With VITE_USE_MOCK=true every call goes to src/api/mock (simulated data);
 * otherwise it calls the FastAPI backend at VITE_API_URL (default "/api").
 */
import { mockApi } from './mock/handlers';
import type { DemoAccountId } from './mock/staffStore';
import {
  clearTokens,
  getAccessToken,
  getRefreshToken,
  notifyUnauthorized,
  setRealUser,
  setTokens,
} from './tokenStore';
import type {
  Appointment,
  BreedingReport,
  BreedingReportInput,
  DonorListing,
  DonorProfile,
  DonorProfileInput,
  DonorRequest,
  DonorRequestInput,
  MisuseReason,
  BedSummary,
  CaseTrend,
  Division,
  DivisionDiseaseSummary,
  DivisionDrivers,
  DivisionId,
  ChatContext,
  ChatFeedback,
  ChatMessage,
  ChatReply,
  Doctor,
  FeverLogEntry,
  FeverLogInput,
  HealthProfile,
  HealthProfileInput,
  HospitalSummary,
  HospitalType,
  Lab,
  LabReport,
  LabReportValue,
  LabReportValueInput,
  LocalizedText,
  LoginInput,
  NotificationPreferences,
  PasswordChangeInput,
  PreventionChecklist,
  ProfileInput,
  RegisterInput,
  ReportDownloadLink,
  ReportExplanation,
  TriageAnswers,
  TriageOutcome,
  TriageResult,
  Slot,
  ForecastRun,
  Notification,
  PreventionTip,
  TrendGroup,
  TrendPeriod,
  User,
} from './types';

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api/v1';

/**
 * Render's free tier can take tens of seconds to wake from an idle sleep, with the connection
 * genuinely open (not erroring) the whole time. Without a bound, a query just sits in `isPending`
 * (skeleton) for however long that takes -- indistinguishable from "stuck forever". This caps a
 * single request so QueryState's error+Retry UI shows up within a bounded wait instead.
 */
export const REQUEST_TIMEOUT_MS = 20_000;

/**
 * Used instead of REQUEST_TIMEOUT_MS until a response (any status) has actually come back once
 * in this page session -- the first request after a cold start is the one that has to outlast
 * Render's ~60s wake-up, not every later one.
 */
export const WAKE_REQUEST_TIMEOUT_MS = 70_000;

/** A GET is retried this many times (in addition to the first attempt) on a network/5xx failure. */
const GET_RETRY_ATTEMPTS = 2;

let serverConfirmedAwake = false;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

function authHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getAccessToken();
  return {
    ...extra,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    if (response.status === 401) {
      clearTokens();
      notifyUnauthorized();
    }
    throw new ApiError(response.statusText, response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/**
 * A bare `AbortSignal.timeout(ms)` schedules a real timer that keeps running even after the
 * request settles on its own, and isn't guaranteed to be unref'd in every runtime -- under a test
 * suite making many calls, the leftover timers pile up and starve unrelated later tests. An
 * AbortController cleared in `finally` as soon as the request settles has no such leak.
 */
async function fetchWithTimeout(input: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeoutMs = serverConfirmedAwake ? REQUEST_TIMEOUT_MS : WAKE_REQUEST_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    serverConfirmedAwake = true;
    return response;
  } finally {
    clearTimeout(timer);
  }
}

let refreshPromise: Promise<string | null> | null = null;

/** Exchanges the stored refresh token for a new access token; null if that isn't possible. */
async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return null;
  refreshPromise ??= (async () => {
    try {
      const response = await fetchWithTimeout(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) return null;
      const data = (await response.json()) as { accessToken: string };
      setTokens({ accessToken: data.accessToken, refreshToken });
      return data.accessToken;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

/**
 * Fetches with the current access token; on a 401, tries once to refresh it and replay the
 * request before giving up. A refresh that fails (or no refresh token at all) returns the
 * original 401 unchanged, so the caller's existing handling (clear tokens, send to login) runs.
 */
async function fetchAuthed(url: string, init: RequestInit): Promise<Response> {
  const response = await fetchWithTimeout(url, init);
  if (response.status !== 401) return response;
  const newAccessToken = await refreshAccessToken();
  if (!newAccessToken) return response;
  const headers = { ...(init.headers as Record<string, string> | undefined) };
  headers.Authorization = `Bearer ${newAccessToken}`;
  return fetchWithTimeout(url, { ...init, headers });
}

export async function http<T>(path: string): Promise<T> {
  const url = `${BASE_URL}${path}`;
  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetchAuthed(url, { headers: authHeaders() });
    } catch (error) {
      // Network failure or our own timeout abort -- retryable, unlike a definite HTTP error
      // (handleResponse below), which retrying would just repeat.
      if (attempt >= GET_RETRY_ATTEMPTS) throw error;
      continue;
    }
    if (response.status >= 500 && attempt < GET_RETRY_ATTEMPTS) continue;
    return await handleResponse<T>(response);
  }
}

export async function send<T>(
  path: string,
  method: 'PUT' | 'PATCH' | 'POST' | 'DELETE',
  body?: unknown,
): Promise<T> {
  const response = await fetchAuthed(`${BASE_URL}${path}`, {
    method,
    headers: authHeaders(body ? { 'Content-Type': 'application/json' } : undefined),
    body: body ? JSON.stringify(body) : undefined,
  });
  return handleResponse<T>(response);
}

export async function sendForm<T>(path: string, method: 'POST', form: FormData): Promise<T> {
  const response = await fetchAuthed(`${BASE_URL}${path}`, {
    method,
    headers: authHeaders(),
    body: form,
  });
  return handleResponse<T>(response);
}

/**
 * Fire-and-forget ping sent once when the app loads, so Render's free instance starts waking
 * up before the user's first real request needs it. Never awaited and never throws.
 */
export function warmUpServer(): void {
  if (USE_MOCK) return;
  void fetchWithTimeout(`${BASE_URL}/health`, {}).catch(() => {});
}

interface ProfileReadShape {
  userId: string;
  name: LocalizedText;
  email: string;
  phone: string;
  role: User['role'];
  divisionId: DivisionId;
  districtId: string;
  alertDivisions: DivisionId[];
  language: User['language'];
  approvalStatus?: User['approvalStatus'];
  organisationId?: string;
}

interface BedAvailabilityShape {
  hospitalId: string;
  generalTotal: number;
  generalAvailable: number;
  icuTotal: number;
  icuAvailable: number;
  updatedAt: string;
}

interface HospitalListItemShape {
  hospitalId: string;
  name: LocalizedText;
  type: HospitalType;
  divisionId: DivisionId;
  districtId: string;
  address: LocalizedText;
  phone: string;
  location: [number, number];
  hasEmergency: boolean;
  beds: BedAvailabilityShape | null;
}

interface HospitalListResponseShape {
  items: HospitalListItemShape[];
  total: number;
  page: number;
  pageSize: number;
}

// The real backend keys districts as "{prefix}-{slug}" (prefix is a 3-letter division
// abbreviation, except Dhaka which uses its full divisionId -- backend/app/seed/data.py), a
// different id space than the mock's (the only source of district data until a /districts
// endpoint exists). A few slugs are also spelled differently than the mock's.
const DISTRICT_SLUG_ALIASES: Record<string, string> = {
  coxsbazar: 'coxs-bazar',
  comilla: 'cumilla',
  jessore: 'jashore',
};

/** "ctg-coxsbazar" -> "coxs-bazar" (mock-compatible); "dhaka-dhaka" -> "dhaka". */
function normalizeDistrictId(districtId: string): string {
  const dashIndex = districtId.indexOf('-');
  const slug = dashIndex === -1 ? districtId : districtId.slice(dashIndex + 1);
  return DISTRICT_SLUG_ALIASES[slug] ?? slug;
}

function humanizeSlug(slug: string): string {
  return slug
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Resolves a normalized district id's name from the (always-mocked) divisions list. */
async function resolveDistrictName(normalizedId: string): Promise<LocalizedText> {
  const divisions = await mockApi.getDivisions();
  for (const division of divisions) {
    const district = division.districts.find((d) => d.districtId === normalizedId);
    if (district) return district.name;
  }
  // The mock's district list is smaller than the backend's -- humanize the slug instead of
  // showing a raw id when there's no mock equivalent. No real bn translation either way.
  const humanized = humanizeSlug(normalizedId);
  return { en: humanized, bn: humanized };
}

async function mapHospitalItem(item: HospitalListItemShape): Promise<HospitalSummary> {
  const districtId = normalizeDistrictId(item.districtId);
  return {
    hospital: {
      hospitalId: item.hospitalId,
      name: item.name,
      type: item.type,
      divisionId: item.divisionId,
      districtId,
      district: await resolveDistrictName(districtId),
      address: item.address,
      phone: item.phone,
      location: item.location,
      hasEmergency: item.hasEmergency,
    },
    beds: item.beds ?? {
      hospitalId: item.hospitalId,
      generalTotal: 0,
      generalAvailable: 0,
      icuTotal: 0,
      icuAvailable: 0,
      updatedAt: new Date(0).toISOString(),
    },
  };
}

/**
 * Backend has no notificationPrefs field yet; default until that phase adds one.
 *
 * Also mirrors the result into tokenStore's `setRealUser`: the single point where a real
 * ProfileRead becomes a `User`, for every path that produces one (login, /users/me, profile
 * edits). Mock-pinned staff handlers running in real mode (`actorFor` in
 * src/api/mock/staffHandlers.ts) read it back from there, since they have no React context of
 * their own to get the signed-in user from.
 */
function mapProfileToUser(profile: ProfileReadShape): User {
  const user: User = {
    userId: profile.userId,
    name: profile.name,
    role: profile.role,
    divisionId: profile.divisionId,
    districtId: profile.districtId,
    email: profile.email,
    phone: profile.phone,
    language: profile.language,
    alertDivisions: profile.alertDivisions,
    notificationPrefs: { appointmentReminders: true, donorRequests: true, reportUpdates: true },
    approvalStatus: profile.approvalStatus,
    organisationId: profile.organisationId,
  };
  setRealUser(user);
  return user;
}

export const api = {
  // Backend's /divisions has no nested districts yet; stay on mock until that's added.
  getDivisions: (): Promise<Division[]> => mockApi.getDivisions(),

  getCurrentUser: (): Promise<User> =>
    USE_MOCK
      ? mockApi.getCurrentUser()
      : http<ProfileReadShape>('/users/me').then(mapProfileToUser),

  login: async (input: LoginInput): Promise<User> => {
    if (USE_MOCK) return mockApi.login(input);
    const tokens = await send<{ accessToken: string; refreshToken: string }>(
      '/auth/login',
      'POST',
      input,
    );
    setTokens(tokens);
    return api.getCurrentUser();
  },

  register: async (input: RegisterInput): Promise<User> => {
    if (USE_MOCK) return mockApi.register(input);
    // districtId is not sent: the backend keys districts as "{divisionId}-{slug}" with a
    // different, larger set per division than the mock's (the only source of district options
    // until a /districts endpoint exists), so a mock-sourced value would always 422.
    await send('/auth/register', 'POST', {
      nameEn: input.name,
      nameBn: input.name,
      email: input.email,
      password: input.password,
      phone: input.phone,
      role: 'citizen',
      divisionId: input.divisionId,
      language: input.language,
    });
    return api.login({ email: input.email, password: input.password });
  },

  logout: async (): Promise<void> => {
    if (USE_MOCK) return;
    try {
      await send('/auth/logout', 'POST', { refreshToken: getRefreshToken() });
    } catch {
      // best-effort: still clear local tokens below
    } finally {
      clearTokens();
    }
  },

  /** Development only: switch the mock logged-in role. The real backend has no such endpoint. */
  setDemoRole: (role: DemoAccountId): Promise<User> =>
    USE_MOCK ? mockApi.setDemoRole(role) : Promise.reject(new ApiError('Demo only', 400)),

  getLatestForecast: (): Promise<ForecastRun> =>
    USE_MOCK ? mockApi.getLatestForecast() : http('/forecasts/latest'),

  getMultiDiseaseSummary: (): Promise<DivisionDiseaseSummary[]> =>
    USE_MOCK ? mockApi.getMultiDiseaseSummary() : http('/forecasts/multi-disease-summary'),

  // No /divisions/{id}/beds/summary route on the backend yet.
  getBedSummary: (divisionId: DivisionId): Promise<BedSummary | null> =>
    mockApi.getBedSummary(divisionId),

  // No /appointments/next route on the backend yet (no citizen booking router at all).
  getNextAppointment: (): Promise<Appointment | null> => mockApi.getNextAppointment(),

  // No /notifications route on the backend yet.
  getNotifications: (): Promise<Notification[]> => mockApi.getNotifications(),

  // No /divisions/{id}/cases route on the backend yet.
  getCaseTrend: (divisionId: DivisionId, period: TrendPeriod): Promise<CaseTrend> =>
    mockApi.getCaseTrend(divisionId, period),

  // No /divisions/{id}/drivers route on the backend yet.
  getDivisionDrivers: (divisionId: DivisionId): Promise<DivisionDrivers> =>
    mockApi.getDivisionDrivers(divisionId),

  // No /me/alerts route on the backend yet.
  setAlertSubscription: (divisionId: DivisionId, enabled: boolean): Promise<User> =>
    mockApi.setAlertSubscription(divisionId, enabled),

  getHospitals: async (): Promise<HospitalSummary[]> => {
    if (USE_MOCK) return mockApi.getHospitals();
    // pageSize=100 (the backend's max): the default of 20 would hide hospitals past the first
    // page from search, and the seed data already has more than 20.
    const response = await http<HospitalListResponseShape>('/hospitals?pageSize=100');
    return Promise.all(response.items.map(mapHospitalItem));
  },

  getHospital: async (hospitalId: string): Promise<HospitalSummary | null> => {
    if (USE_MOCK) return mockApi.getHospital(hospitalId);
    try {
      const item = await http<HospitalListItemShape>(`/hospitals/${hospitalId}`);
      return mapHospitalItem(item);
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      throw error;
    }
  },

  // No public GET /hospitals/{id}/doctors endpoint on the backend yet.
  getDoctors: (hospitalId: string): Promise<Doctor[]> => mockApi.getDoctors(hospitalId),

  getSlots: (doctorId: string, isoDate: string): Promise<Slot[]> =>
    USE_MOCK
      ? mockApi.getSlots(doctorId, isoDate)
      : http(`/doctors/${doctorId}/slots?date=${isoDate}`),

  // No citizen appointment-booking router on the backend yet.
  getAppointments: (): Promise<Appointment[]> => mockApi.getAppointments(),

  bookAppointment: (slotId: string, patientName: string): Promise<Appointment> =>
    mockApi.bookAppointment(slotId, patientName),

  cancelAppointment: (appointmentId: string): Promise<Appointment> =>
    mockApi.cancelAppointment(appointmentId),

  rescheduleAppointment: (appointmentId: string, slotId: string): Promise<Appointment> =>
    mockApi.rescheduleAppointment(appointmentId, slotId),

  // No /prevention/tip-of-the-day route on the backend yet.
  getPreventionTip: (): Promise<PreventionTip | null> => mockApi.getPreventionTip(),

  // No backend GET for triage history yet.
  getLastTriageResult: (): Promise<TriageResult | null> => mockApi.getLastTriageResult(),

  /**
   * The backend recomputes the outcome itself from the answers (keep `features/triage/rules.ts`
   * in sync with it) and returns no resultId/userId/createdAt, so those are synthesized here;
   * `outcome` in the returned TriageResult is this function's own parameter, matching what the
   * UI already showed, not whatever the backend computed.
   */
  saveTriageResult: async (
    outcome: TriageOutcome,
    answers: TriageAnswers,
  ): Promise<TriageResult> => {
    if (USE_MOCK) return mockApi.saveTriageResult(outcome, answers);
    await send('/triage/assess', 'POST', {
      disease: answers.disease,
      ageGroup: answers.ageGroup,
      feverDays: answers.feverDays,
      symptoms: answers.symptoms,
      warningSigns: answers.warningSigns,
      riskFactors: answers.riskFactors,
    });
    return {
      resultId: crypto.randomUUID(),
      userId: '',
      answers,
      outcome,
      createdAt: new Date().toISOString(),
    };
  },

  getFeverLog: (): Promise<FeverLogEntry[]> =>
    USE_MOCK ? mockApi.getFeverLog() : http('/feverlogs'),

  addFeverLogEntry: (input: FeverLogInput): Promise<FeverLogEntry> =>
    USE_MOCK ? mockApi.addFeverLogEntry(input) : send('/feverlogs', 'POST', input),

  updateFeverLogEntry: (entryId: string, input: FeverLogInput): Promise<FeverLogEntry> =>
    USE_MOCK
      ? mockApi.updateFeverLogEntry(entryId, input)
      : send(`/feverlogs/${entryId}`, 'PUT', input),

  // The backend returns 204 with no body, so the entryId is supplied locally, not from the response.
  deleteFeverLogEntry: async (entryId: string): Promise<{ entryId: string }> => {
    if (USE_MOCK) return mockApi.deleteFeverLogEntry(entryId);
    await send(`/feverlogs/${entryId}`, 'DELETE');
    return { entryId };
  },

  getHealthProfile: (): Promise<HealthProfile> =>
    USE_MOCK ? mockApi.getHealthProfile() : http('/health-profile'),

  saveHealthProfile: (input: HealthProfileInput): Promise<HealthProfile> =>
    USE_MOCK ? mockApi.saveHealthProfile(input) : send('/health-profile', 'PUT', input),

  getLabReports: (): Promise<LabReport[]> =>
    USE_MOCK ? mockApi.getLabReports() : http('/reports'),

  uploadLabReport: (file: File, testDate: string, labName: string): Promise<LabReport> => {
    if (USE_MOCK) return mockApi.uploadLabReport(file, testDate, labName);
    const form = new FormData();
    form.append('file', file);
    form.append('testDate', testDate);
    form.append('labName', labName);
    return sendForm('/reports', 'POST', form);
  },

  saveLabReportValues: (
    reportId: string,
    values: LabReportValueInput[],
  ): Promise<LabReportValue[]> =>
    USE_MOCK
      ? mockApi.saveLabReportValues(reportId, values)
      : send(`/reports/${reportId}/values`, 'PUT', values),

  // The backend returns 204 with no body, so the reportId is supplied locally, not from the response.
  deleteLabReport: async (reportId: string): Promise<{ reportId: string }> => {
    if (USE_MOCK) return mockApi.deleteLabReport(reportId);
    await send(`/reports/${reportId}`, 'DELETE');
    return { reportId };
  },

  getLabReportDownloadLink: (reportId: string): Promise<ReportDownloadLink> =>
    USE_MOCK
      ? mockApi.getLabReportDownloadLink(reportId)
      : send(`/reports/${reportId}/download-link`, 'POST'),

  getReportTrends: (): Promise<TrendGroup[]> =>
    USE_MOCK ? mockApi.getReportTrends() : http('/reports/trends'),

  getReportExplanation: (reportId: string): Promise<ReportExplanation> =>
    USE_MOCK ? mockApi.getReportExplanation(reportId) : http(`/reports/${reportId}/explain`),

  // No /labs router on the backend yet.
  getLabs: (): Promise<Lab[]> => mockApi.getLabs(),

  // No chatbot router on the backend yet (schema exists, no route).
  sendChatMessage: (text: string, ctx: ChatContext): Promise<ChatReply> =>
    mockApi.sendChatMessage(text, ctx),

  getChatHistory: (): Promise<ChatMessage[]> => mockApi.getChatHistory(),

  saveChatHistory: (messages: ChatMessage[]): Promise<{ count: number }> =>
    mockApi.saveChatHistory(messages),

  clearChatHistory: (): Promise<{ count: number }> => mockApi.clearChatHistory(),

  sendChatFeedback: (
    messageId: string,
    feedback: ChatFeedback | null,
  ): Promise<{ messageId: string }> => mockApi.sendChatFeedback(messageId, feedback),

  // No donors router on the backend yet (schema exists, no route).
  getDonors: (): Promise<DonorListing[]> => mockApi.getDonors(),

  getMyDonorProfile: (): Promise<DonorProfile | null> => mockApi.getMyDonorProfile(),

  saveDonorProfile: (input: DonorProfileInput): Promise<DonorProfile> =>
    mockApi.saveDonorProfile(input),

  setDonorAvailability: (available: boolean): Promise<DonorProfile> =>
    mockApi.setDonorAvailability(available),

  getMyDonorRequests: (): Promise<DonorRequest[]> => mockApi.getMyDonorRequests(),

  createDonorRequest: (input: DonorRequestInput): Promise<DonorRequest> =>
    mockApi.createDonorRequest(input),

  markDonorRequestFulfilled: (requestId: string): Promise<DonorRequest> =>
    mockApi.markDonorRequestFulfilled(requestId),

  getDonorInbox: (): Promise<DonorRequest[]> => mockApi.getDonorInbox(),

  respondToDonorRequest: (requestId: string, accept: boolean): Promise<DonorRequest> =>
    mockApi.respondToDonorRequest(requestId, accept),

  reportDonorMisuse: (
    requestId: string,
    reason: MisuseReason,
    note: string,
  ): Promise<{ requestId: string }> => mockApi.reportDonorMisuse(requestId, reason, note),

  // No breeding-reports router on the backend yet (schema/model exist, no route).
  getMyBreedingReports: (): Promise<BreedingReport[]> => mockApi.getMyBreedingReports(),

  createBreedingReport: (input: BreedingReportInput): Promise<BreedingReport> =>
    mockApi.createBreedingReport(input),

  getChecklist: (): Promise<PreventionChecklist> =>
    USE_MOCK ? mockApi.getChecklist() : http('/checklist/me'),

  saveChecklist: (checked: string[]): Promise<PreventionChecklist> =>
    USE_MOCK ? mockApi.saveChecklist(checked) : send('/checklist/me', 'PUT', { checked }),

  // districtId is not sent -- same reason as `register` above.
  updateProfile: (input: ProfileInput): Promise<User> =>
    USE_MOCK
      ? mockApi.updateProfile(input)
      : send<ProfileReadShape>('/users/me', 'PATCH', {
          nameEn: input.name,
          nameBn: input.name,
          phone: input.phone,
          divisionId: input.divisionId,
        }).then(mapProfileToUser),

  // No password-change route on the backend yet.
  changePassword: (input: PasswordChangeInput): Promise<{ ok: true }> =>
    mockApi.changePassword(input),

  // Backend User model has no notificationPrefs field yet.
  updateNotificationPrefs: (prefs: NotificationPreferences): Promise<User> =>
    mockApi.updateNotificationPrefs(prefs),

  updateLanguage: (language: User['language']): Promise<User> =>
    USE_MOCK
      ? mockApi.updateLanguage(language)
      : send<ProfileReadShape>('/users/me', 'PATCH', { language }).then(mapProfileToUser),
};
