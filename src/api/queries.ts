import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { saveLastSeenDivisions, saveLastSeenForecast } from '@/lib/lastSeen';
import { api, USE_MOCK } from './client';
import type { DemoAccountId } from './mock/staffStore';
import type {
  BreedingReportInput,
  DivisionId,
  DonorProfileInput,
  DonorRequestInput,
  MisuseReason,
  FeverLogInput,
  HealthProfileInput,
  LabReportValueInput,
  NotificationPreferences,
  PasswordChangeInput,
  PreventionChecklist,
  ProfileInput,
  TriageAnswers,
  TriageOutcome,
  TrendPeriod,
  User,
} from './types';

export const queryKeys = {
  divisions: ['divisions'] as const,
  me: ['me'] as const,
  forecast: ['forecast', 'latest'] as const,
  multiDiseaseSummary: ['forecast', 'multi-disease-summary'] as const,
  beds: (divisionId: DivisionId) => ['beds', 'summary', divisionId] as const,
  nextAppointment: ['appointments', 'next'] as const,
  notifications: ['notifications'] as const,
  caseTrend: (divisionId: DivisionId, period: TrendPeriod) =>
    ['cases', divisionId, period] as const,
  preventionTip: ['prevention', 'tip'] as const,
  drivers: (divisionId: DivisionId) => ['drivers', divisionId] as const,
  hospitals: ['hospitals'] as const,
  hospital: (hospitalId: string) => ['hospitals', hospitalId] as const,
  doctors: (hospitalId: string) => ['doctors', hospitalId] as const,
  slots: (doctorId: string, isoDate: string) => ['slots', doctorId, isoDate] as const,
  appointments: ['appointments'] as const,
  lastTriage: ['me', 'triage', 'latest'] as const,
  feverLog: ['me', 'fever-log'] as const,
  healthProfile: ['me', 'health-profile'] as const,
  labReports: ['me', 'lab-reports'] as const,
  reportTrends: ['me', 'report-trends'] as const,
  checklist: ['me', 'prevention-checklist'] as const,
  labs: ['labs'] as const,
  chatHistory: ['me', 'chat'] as const,
  donors: ['donors'] as const,
  donorProfile: ['me', 'donor-profile'] as const,
  myDonorRequests: ['me', 'donor-requests'] as const,
  donorInbox: ['me', 'donor-inbox'] as const,
  breedingReports: ['me', 'breeding-reports'] as const,
};

/** Division list; also kept on the device for the offline page. */
export const useDivisions = () =>
  useQuery({
    queryKey: queryKeys.divisions,
    queryFn: async () => {
      const list = await api.getDivisions();
      saveLastSeenDivisions(list);
      return list;
    },
    staleTime: Infinity,
  });

export const useCurrentUser = () =>
  useQuery({ queryKey: queryKeys.me, queryFn: api.getCurrentUser });

/** Latest forecast run; today's risk is kept on the device for the offline page. */
export const useLatestForecast = () =>
  useQuery({
    queryKey: queryKeys.forecast,
    queryFn: async () => {
      const run = await api.getLatestForecast();
      saveLastSeenForecast(run);
      return run;
    },
  });

export const useMultiDiseaseSummary = () =>
  useQuery({
    queryKey: queryKeys.multiDiseaseSummary,
    queryFn: api.getMultiDiseaseSummary,
  });

export const useBedSummary = (divisionId: DivisionId) =>
  useQuery({ queryKey: queryKeys.beds(divisionId), queryFn: () => api.getBedSummary(divisionId) });

export const useNextAppointment = () =>
  useQuery({ queryKey: queryKeys.nextAppointment, queryFn: api.getNextAppointment });

export const useNotifications = () =>
  useQuery({ queryKey: queryKeys.notifications, queryFn: api.getNotifications });

export const useCaseTrend = (divisionId: DivisionId, period: TrendPeriod) =>
  useQuery({
    queryKey: queryKeys.caseTrend(divisionId, period),
    queryFn: () => api.getCaseTrend(divisionId, period),
  });

export const usePreventionTip = () =>
  useQuery({ queryKey: queryKeys.preventionTip, queryFn: api.getPreventionTip });

export const useDivisionDrivers = (divisionId: DivisionId | null) =>
  useQuery({
    queryKey: queryKeys.drivers(divisionId ?? 'dhaka'),
    queryFn: () => api.getDivisionDrivers(divisionId ?? 'dhaka'),
    enabled: divisionId !== null,
  });

/** Turn risk alerts for a division on or off; updates the cached user. */
export function useAlertSubscription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ divisionId, enabled }: { divisionId: DivisionId; enabled: boolean }) =>
      api.setAlertSubscription(divisionId, enabled),
    // In real mode this is still mock-simulated (no backend route): the returned user is the
    // mock demo account, not the real signed-in one, so it must not overwrite the real cache.
    onSuccess: (user) => {
      if (USE_MOCK) queryClient.setQueryData(queryKeys.me, user);
    },
  });
}

export const useHospitals = () =>
  useQuery({ queryKey: queryKeys.hospitals, queryFn: api.getHospitals });

export const useHospital = (hospitalId: string) =>
  useQuery({
    queryKey: queryKeys.hospital(hospitalId),
    queryFn: () => api.getHospital(hospitalId),
  });

export const useDoctors = (hospitalId: string) =>
  useQuery({ queryKey: queryKeys.doctors(hospitalId), queryFn: () => api.getDoctors(hospitalId) });

/** Live slot places — always refetched so remaining places stay current. */
export const useSlots = (doctorId: string | null, isoDate: string | null) =>
  useQuery({
    queryKey: queryKeys.slots(doctorId ?? '', isoDate ?? ''),
    queryFn: () => api.getSlots(doctorId ?? '', isoDate ?? ''),
    enabled: Boolean(doctorId && isoDate),
    staleTime: 0,
  });

/** All of the user's appointments (upcoming and past). Includes the dashboard "next" query key. */
export const useAppointments = (enabled = true) =>
  useQuery({
    queryKey: queryKeys.appointments,
    queryFn: api.getAppointments,
    enabled,
    staleTime: 0,
  });

/** After any booking change: refresh appointments (incl. dashboard card) and slot places. */
function useInvalidateBookings() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.appointments }),
      queryClient.invalidateQueries({ queryKey: ['slots'] }),
    ]);
}

export function useBookAppointment() {
  const invalidate = useInvalidateBookings();
  return useMutation({
    mutationFn: ({ slotId, patientName }: { slotId: string; patientName: string }) =>
      api.bookAppointment(slotId, patientName),
    onSettled: invalidate,
  });
}

export function useCancelAppointment() {
  const invalidate = useInvalidateBookings();
  return useMutation({
    mutationFn: (appointmentId: string) => api.cancelAppointment(appointmentId),
    onSettled: invalidate,
  });
}

export function useRescheduleAppointment() {
  const invalidate = useInvalidateBookings();
  return useMutation({
    mutationFn: ({ appointmentId, slotId }: { appointmentId: string; slotId: string }) =>
      api.rescheduleAppointment(appointmentId, slotId),
    onSettled: invalidate,
  });
}

/* ---------- Symptom checker, fever log, checklist (Phase 7) ---------- */

export const useLastTriageResult = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.lastTriage, queryFn: api.getLastTriageResult, enabled });

export function useSaveTriageResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ outcome, answers }: { outcome: TriageOutcome; answers: TriageAnswers }) =>
      api.saveTriageResult(outcome, answers),
    onSuccess: (result) => queryClient.setQueryData(queryKeys.lastTriage, result),
  });
}

export const useFeverLog = (enabled = true) =>
  useQuery({ queryKey: queryKeys.feverLog, queryFn: api.getFeverLog, enabled });

function useInvalidateFeverLog() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKeys.feverLog });
}

export function useAddFeverLogEntry() {
  const invalidate = useInvalidateFeverLog();
  return useMutation({
    mutationFn: (input: FeverLogInput) => api.addFeverLogEntry(input),
    onSettled: invalidate,
  });
}

export function useUpdateFeverLogEntry() {
  const invalidate = useInvalidateFeverLog();
  return useMutation({
    mutationFn: ({ entryId, input }: { entryId: string; input: FeverLogInput }) =>
      api.updateFeverLogEntry(entryId, input),
    onSettled: invalidate,
  });
}

export function useDeleteFeverLogEntry() {
  const invalidate = useInvalidateFeverLog();
  return useMutation({
    mutationFn: (entryId: string) => api.deleteFeverLogEntry(entryId),
    onSettled: invalidate,
  });
}

export const useHealthProfile = () =>
  useQuery({ queryKey: queryKeys.healthProfile, queryFn: api.getHealthProfile });

export function useSaveHealthProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: HealthProfileInput) => api.saveHealthProfile(input),
    onSuccess: (profile) => queryClient.setQueryData(queryKeys.healthProfile, profile),
  });
}

export const useLabReports = () =>
  useQuery({ queryKey: queryKeys.labReports, queryFn: api.getLabReports });

export const useReportTrends = () =>
  useQuery({ queryKey: queryKeys.reportTrends, queryFn: api.getReportTrends });

function useInvalidateLabReports() {
  const queryClient = useQueryClient();
  // Returns the combined promise so onSettled/mutateAsync wait for the refetch, not just the
  // invalidation call itself — otherwise a caller awaiting the mutation can still see stale data.
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.labReports }),
      queryClient.invalidateQueries({ queryKey: queryKeys.reportTrends }),
    ]);
}

export function useUploadLabReport() {
  const invalidate = useInvalidateLabReports();
  return useMutation({
    mutationFn: ({ file, testDate, labName }: { file: File; testDate: string; labName: string }) =>
      api.uploadLabReport(file, testDate, labName),
    onSettled: invalidate,
  });
}

export function useSaveLabReportValues() {
  const invalidate = useInvalidateLabReports();
  return useMutation({
    mutationFn: ({
      reportId,
      values,
    }: {
      reportId: string;
      values: LabReportValueInput[];
    }) => api.saveLabReportValues(reportId, values),
    onSettled: invalidate,
  });
}

export function useDeleteLabReport() {
  const invalidate = useInvalidateLabReports();
  return useMutation({
    mutationFn: (reportId: string) => api.deleteLabReport(reportId),
    onSettled: invalidate,
  });
}

/** Triggered on demand per download click — not a passive query, since each link is
 * single-use-ish (15-minute signed token) and shouldn't be cached/refetched automatically. */
export function useLabReportDownloadLink() {
  return useMutation({
    mutationFn: (reportId: string) => api.getLabReportDownloadLink(reportId),
  });
}

export const useChecklist = (enabled: boolean) =>
  useQuery({ queryKey: queryKeys.checklist, queryFn: api.getChecklist, enabled });

/** Saves ticks optimistically; rolls back if the save fails. */
export function useSaveChecklist() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (checked: string[]) => api.saveChecklist(checked),
    onMutate: async (checked) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.checklist });
      const previous = queryClient.getQueryData<PreventionChecklist>(queryKeys.checklist);
      queryClient.setQueryData<PreventionChecklist>(queryKeys.checklist, {
        checked,
        updatedAt: previous?.updatedAt ?? '',
      });
      return { previous };
    },
    onError: (_error, _checked, context) => {
      if (context?.previous) queryClient.setQueryData(queryKeys.checklist, context.previous);
    },
    onSuccess: (list) => queryClient.setQueryData(queryKeys.checklist, list),
  });
}

/* ---------- Labs and chatbot (Phase 8) ---------- */

export const useLabs = () => useQuery({ queryKey: queryKeys.labs, queryFn: api.getLabs });

/** Saved chat (logged-in users only). Read once per visit; the page keeps its own state. */
export const useChatHistory = (enabled: boolean) =>
  useQuery({
    queryKey: queryKeys.chatHistory,
    queryFn: api.getChatHistory,
    enabled,
    staleTime: Infinity,
  });

/* ---------- Donors and breeding-site reports (Phase 9) ---------- */

export const useDonors = () => useQuery({ queryKey: queryKeys.donors, queryFn: api.getDonors });

export const useMyDonorProfile = (enabled = true) =>
  useQuery({ queryKey: queryKeys.donorProfile, queryFn: api.getMyDonorProfile, enabled });

export function useSaveDonorProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: DonorProfileInput) => api.saveDonorProfile(input),
    onSuccess: (profile) => {
      queryClient.setQueryData(queryKeys.donorProfile, profile);
      // Mock mode only: the demo role becomes "donor", so show it at once. In real mode this
      // is still mock-simulated (no backend route) and profile.userId is the mock donor's, not
      // the real signed-in user's -- merging it in would corrupt the real cached identity.
      if (USE_MOCK) {
        queryClient.setQueryData<User>(queryKeys.me, (user) =>
          user ? { ...user, role: 'donor', userId: profile.userId } : user,
        );
      }
      // The inbox may have new requests.
      void queryClient.invalidateQueries({ queryKey: queryKeys.me, exact: true });
      void queryClient.invalidateQueries({ queryKey: queryKeys.donorInbox });
      void queryClient.invalidateQueries({ queryKey: queryKeys.donors });
    },
  });
}

export function useSetDonorAvailability() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (available: boolean) => api.setDonorAvailability(available),
    onSuccess: (profile) => queryClient.setQueryData(queryKeys.donorProfile, profile),
  });
}

export const useMyDonorRequests = (enabled = true) =>
  useQuery({
    queryKey: queryKeys.myDonorRequests,
    queryFn: api.getMyDonorRequests,
    enabled,
    staleTime: 0,
  });

export function useCreateDonorRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: DonorRequestInput) => api.createDonorRequest(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.myDonorRequests }),
  });
}

export function useMarkDonorRequestFulfilled() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (requestId: string) => api.markDonorRequestFulfilled(requestId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.myDonorRequests }),
  });
}

export const useDonorInbox = (enabled = true) =>
  useQuery({ queryKey: queryKeys.donorInbox, queryFn: api.getDonorInbox, enabled, staleTime: 0 });

export function useRespondToDonorRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ requestId, accept }: { requestId: string; accept: boolean }) =>
      api.respondToDonorRequest(requestId, accept),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.donorInbox }),
  });
}

export function useReportDonorMisuse() {
  return useMutation({
    mutationFn: (args: { requestId: string; reason: MisuseReason; note: string }) =>
      api.reportDonorMisuse(args.requestId, args.reason, args.note),
  });
}

export const useMyBreedingReports = (enabled = true) =>
  useQuery({
    queryKey: queryKeys.breedingReports,
    queryFn: api.getMyBreedingReports,
    enabled,
    staleTime: 0,
  });

export function useCreateBreedingReport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: BreedingReportInput) => api.createBreedingReport(input),
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.breedingReports }),
  });
}

/* ---------- Profile and health record (Phase 11) ---------- */

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ProfileInput) => api.updateProfile(input),
    onSuccess: (user) => queryClient.setQueryData(queryKeys.me, user),
  });
}

export function useChangePassword() {
  return useMutation({
    mutationFn: (input: PasswordChangeInput) => api.changePassword(input),
  });
}

export function useUpdateNotificationPrefs() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (prefs: NotificationPreferences) => api.updateNotificationPrefs(prefs),
    // Backend has no notificationPrefs field: this always resolves the mock demo user, which
    // must not overwrite the real signed-in user's cache in real mode.
    onSuccess: (user) => {
      if (USE_MOCK) queryClient.setQueryData(queryKeys.me, user);
    },
  });
}

export function useUpdateLanguage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (language: User['language']) => api.updateLanguage(language),
    onSuccess: (user) => queryClient.setQueryData(queryKeys.me, user),
  });
}

/** Dev only: switch the demo role; every cached query belongs to the old account. */
export function useSetDemoRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (role: DemoAccountId) => api.setDemoRole(role),
    onSuccess: async (user) => {
      queryClient.setQueryData(queryKeys.me, user);
      await queryClient.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== 'me' || query.queryKey.length > 1,
      });
    },
  });
}
