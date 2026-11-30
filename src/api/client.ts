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
  DivisionDrivers,
  DivisionId,
  ChatContext,
  ChatFeedback,
  ChatMessage,
  ChatReply,
  Doctor,
  FeverLogEntry,
  FeverLogInput,
  HospitalSummary,
  HospitalType,
  Lab,
  LocalizedText,
  LoginInput,
  NotificationPreferences,
  PasswordChangeInput,
  PreventionChecklist,
  ProfileInput,
  RegisterInput,
  TriageAnswers,
  TriageOutcome,
  TriageResult,
  Slot,
  ForecastRun,
  Notification,
  PreventionTip,
  TrendPeriod,
  User,
} from './types';

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
const BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api/v1';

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
  return (await response.json()) as T;
}

export async function http<T>(path: string): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, { headers: authHeaders() });
  return handleResponse<T>(response);
}

export async function send<T>(
  path: string,
  method: 'PUT' | 'PATCH' | 'POST' | 'DELETE',
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: authHeaders(body ? { 'Content-Type': 'application/json' } : undefined),
    body: body ? JSON.stringify(body) : undefined,
  });
  return handleResponse<T>(response);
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

/** Backend has no /districts endpoint yet; resolve the name from the (always-mocked) divisions list. */
async function resolveDistrictName(districtId: string): Promise<LocalizedText> {
  const divisions = await mockApi.getDivisions();
  for (const division of divisions) {
    const district = division.districts.find((d) => d.districtId === districtId);
    if (district) return district.name;
  }
  return { en: districtId, bn: districtId };
}

async function mapHospitalItem(item: HospitalListItemShape): Promise<HospitalSummary> {
  return {
    hospital: {
      hospitalId: item.hospitalId,
      name: item.name,
      type: item.type,
      divisionId: item.divisionId,
      districtId: item.districtId,
      district: await resolveDistrictName(item.districtId),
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

/** Backend has no notificationPrefs field yet; default until that phase adds one. */
function mapProfileToUser(profile: ProfileReadShape): User {
  return {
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
    await send('/auth/register', 'POST', {
      nameEn: input.name,
      nameBn: input.name,
      email: input.email,
      password: input.password,
      phone: input.phone,
      role: 'citizen',
      divisionId: input.divisionId,
      districtId: input.districtId,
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

  getBedSummary: (divisionId: DivisionId): Promise<BedSummary | null> =>
    USE_MOCK ? mockApi.getBedSummary(divisionId) : http(`/divisions/${divisionId}/beds/summary`),

  getNextAppointment: (): Promise<Appointment | null> =>
    USE_MOCK ? mockApi.getNextAppointment() : http('/appointments/next'),

  getNotifications: (): Promise<Notification[]> =>
    USE_MOCK ? mockApi.getNotifications() : http('/notifications'),

  getCaseTrend: (divisionId: DivisionId, period: TrendPeriod): Promise<CaseTrend> =>
    USE_MOCK
      ? mockApi.getCaseTrend(divisionId, period)
      : http(`/divisions/${divisionId}/cases?period=${period}`),

  getDivisionDrivers: (divisionId: DivisionId): Promise<DivisionDrivers> =>
    USE_MOCK ? mockApi.getDivisionDrivers(divisionId) : http(`/divisions/${divisionId}/drivers`),

  setAlertSubscription: (divisionId: DivisionId, enabled: boolean): Promise<User> =>
    USE_MOCK
      ? mockApi.setAlertSubscription(divisionId, enabled)
      : send(`/me/alerts/${divisionId}`, enabled ? 'PUT' : 'DELETE'),

  getHospitals: async (): Promise<HospitalSummary[]> => {
    if (USE_MOCK) return mockApi.getHospitals();
    const response = await http<HospitalListResponseShape>('/hospitals');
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

  getAppointments: (): Promise<Appointment[]> =>
    USE_MOCK ? mockApi.getAppointments() : http('/appointments'),

  bookAppointment: (slotId: string, patientName: string): Promise<Appointment> =>
    USE_MOCK
      ? mockApi.bookAppointment(slotId, patientName)
      : send('/appointments', 'POST', { slotId, patientName }),

  cancelAppointment: (appointmentId: string): Promise<Appointment> =>
    USE_MOCK
      ? mockApi.cancelAppointment(appointmentId)
      : send(`/appointments/${appointmentId}/cancel`, 'POST'),

  rescheduleAppointment: (appointmentId: string, slotId: string): Promise<Appointment> =>
    USE_MOCK
      ? mockApi.rescheduleAppointment(appointmentId, slotId)
      : send(`/appointments/${appointmentId}/reschedule`, 'POST', { slotId }),

  getPreventionTip: (): Promise<PreventionTip | null> =>
    USE_MOCK ? mockApi.getPreventionTip() : http('/prevention/tip-of-the-day'),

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

  deleteFeverLogEntry: (entryId: string): Promise<{ entryId: string }> =>
    USE_MOCK ? mockApi.deleteFeverLogEntry(entryId) : send(`/feverlogs/${entryId}`, 'DELETE'),

  getLabs: (): Promise<Lab[]> => (USE_MOCK ? mockApi.getLabs() : http('/labs')),

  sendChatMessage: (text: string, ctx: ChatContext): Promise<ChatReply> =>
    USE_MOCK ? mockApi.sendChatMessage(text, ctx) : send('/chat', 'POST', { text, ...ctx }),

  getChatHistory: (): Promise<ChatMessage[]> =>
    USE_MOCK ? mockApi.getChatHistory() : http('/me/chat'),

  saveChatHistory: (messages: ChatMessage[]): Promise<{ count: number }> =>
    USE_MOCK ? mockApi.saveChatHistory(messages) : send('/me/chat', 'PUT', { messages }),

  clearChatHistory: (): Promise<{ count: number }> =>
    USE_MOCK ? mockApi.clearChatHistory() : send('/me/chat', 'DELETE'),

  sendChatFeedback: (
    messageId: string,
    feedback: ChatFeedback | null,
  ): Promise<{ messageId: string }> =>
    USE_MOCK
      ? mockApi.sendChatFeedback(messageId, feedback)
      : send(`/chat/messages/${messageId}/feedback`, 'PUT', { feedback }),

  getDonors: (): Promise<DonorListing[]> => (USE_MOCK ? mockApi.getDonors() : http('/donors')),

  getMyDonorProfile: (): Promise<DonorProfile | null> =>
    USE_MOCK ? mockApi.getMyDonorProfile() : http('/me/donor-profile'),

  saveDonorProfile: (input: DonorProfileInput): Promise<DonorProfile> =>
    USE_MOCK ? mockApi.saveDonorProfile(input) : send('/me/donor-profile', 'PUT', input),

  setDonorAvailability: (available: boolean): Promise<DonorProfile> =>
    USE_MOCK
      ? mockApi.setDonorAvailability(available)
      : send('/me/donor-profile/availability', 'PUT', { available }),

  getMyDonorRequests: (): Promise<DonorRequest[]> =>
    USE_MOCK ? mockApi.getMyDonorRequests() : http('/me/donor-requests'),

  createDonorRequest: (input: DonorRequestInput): Promise<DonorRequest> =>
    USE_MOCK ? mockApi.createDonorRequest(input) : send('/donor-requests', 'POST', input),

  markDonorRequestFulfilled: (requestId: string): Promise<DonorRequest> =>
    USE_MOCK
      ? mockApi.markDonorRequestFulfilled(requestId)
      : send(`/donor-requests/${requestId}/fulfilled`, 'POST'),

  getDonorInbox: (): Promise<DonorRequest[]> =>
    USE_MOCK ? mockApi.getDonorInbox() : http('/me/donor-inbox'),

  respondToDonorRequest: (requestId: string, accept: boolean): Promise<DonorRequest> =>
    USE_MOCK
      ? mockApi.respondToDonorRequest(requestId, accept)
      : send(`/donor-requests/${requestId}/${accept ? 'accept' : 'decline'}`, 'POST'),

  reportDonorMisuse: (
    requestId: string,
    reason: MisuseReason,
    note: string,
  ): Promise<{ requestId: string }> =>
    USE_MOCK
      ? mockApi.reportDonorMisuse(requestId, reason, note)
      : send(`/donor-requests/${requestId}/misuse`, 'POST', { reason, note }),

  getMyBreedingReports: (): Promise<BreedingReport[]> =>
    USE_MOCK ? mockApi.getMyBreedingReports() : http('/me/breeding-reports'),

  createBreedingReport: (input: BreedingReportInput): Promise<BreedingReport> =>
    USE_MOCK ? mockApi.createBreedingReport(input) : send('/breeding-reports', 'POST', input),

  getChecklist: (): Promise<PreventionChecklist> =>
    USE_MOCK ? mockApi.getChecklist() : http('/checklist/me'),

  saveChecklist: (checked: string[]): Promise<PreventionChecklist> =>
    USE_MOCK ? mockApi.saveChecklist(checked) : send('/checklist/me', 'PUT', { checked }),

  updateProfile: (input: ProfileInput): Promise<User> =>
    USE_MOCK
      ? mockApi.updateProfile(input)
      : send<ProfileReadShape>('/users/me', 'PATCH', {
          nameEn: input.name,
          nameBn: input.name,
          phone: input.phone,
          divisionId: input.divisionId,
          districtId: input.districtId,
        }).then(mapProfileToUser),

  changePassword: (input: PasswordChangeInput): Promise<{ ok: true }> =>
    USE_MOCK ? mockApi.changePassword(input) : send('/me/password', 'PUT', input),

  updateNotificationPrefs: (prefs: NotificationPreferences): Promise<User> =>
    USE_MOCK
      ? mockApi.updateNotificationPrefs(prefs)
      : send('/me/notification-prefs', 'PUT', prefs),

  updateLanguage: (language: User['language']): Promise<User> =>
    USE_MOCK
      ? mockApi.updateLanguage(language)
      : send<ProfileReadShape>('/users/me', 'PATCH', { language }).then(mapProfileToUser),
};
