/**
 * Typed client for the staff portals (hospital, lab, authority, admin). Same rule as
 * client.ts: VITE_USE_MOCK=true uses src/api/mock, otherwise the FastAPI backend.
 */
import { http, send, USE_MOCK } from './client';
import { staffMockApi as mock } from './mock/staffHandlers';
import type {
  Analytics,
  AuditEntry,
  AuthorityReport,
  BedAvailability,
  BedUpdateInput,
  BreedingReportStatus,
  DirectoryDonor,
  DirectoryEditInput,
  DirectoryHospital,
  DirectoryKind,
  DirectoryLab,
  DirectoryUser,
  ForecastJob,
  HospitalAppointment,
  KnowledgeSource,
  KnowledgeSourceInput,
  Lab,
  LabListingInput,
  PreventionTask,
  PreventionTaskInput,
  PreventionTaskStatus,
  PublishedSlot,
  SlotDraft,
  SlotGeneratorInput,
  StaffDoctor,
  StaffDoctorInput,
  StaffHospital,
  StaffSignup,
  WeeklyScheduleDay,
} from './types';

export const staffApi = {
  /* hospital staff */
  // No bare GET /staff/hospital route on the backend yet.
  getStaffHospital: (): Promise<StaffHospital | null> => mock.getStaffHospital(),
  // Backend route is PATCH, not PUT -- and there's no real staff login path through this
  // phase's auth (register only creates citizens), so this can't be exercised end-to-end
  // either way. Pinned to mock, same reasoning as getStaffHospital above.
  updateBeds: (input: BedUpdateInput): Promise<BedAvailability> => mock.updateBeds(input),
  getStaffDoctors: (): Promise<StaffDoctor[]> =>
    USE_MOCK ? mock.getStaffDoctors() : http('/staff/hospital/doctors'),
  // Create sends {name, specialty, phone}; the backend needs {nameEn, nameBn, specialtyEn,
  // specialtyBn, phone}. Update sends PUT; the backend route is PATCH. Pinned to mock.
  saveDoctor: (doctorId: string | null, input: StaffDoctorInput): Promise<StaffDoctor> =>
    mock.saveDoctor(doctorId, input),
  // No PUT .../doctors/{id}/active route; the backend has separate activate/deactivate
  // endpoints instead, not yet wired here.
  setDoctorActive: (doctorId: string, active: boolean): Promise<StaffDoctor> =>
    mock.setDoctorActive(doctorId, active),
  // Sends {schedule: WeeklyScheduleDay[]}; the backend needs {entries: [{weekday, startTime,
  // endTime}, …]}, a different shape entirely. Pinned to mock.
  saveSchedule: (doctorId: string, schedule: WeeklyScheduleDay[]): Promise<StaffDoctor> =>
    mock.saveSchedule(doctorId, schedule),
  // No GET /staff/hospital/slots, POST .../slots/preview or POST .../slots routes; the backend
  // only has a single POST /slots/generate that creates immediately (no preview step).
  getPublishedSlots: (): Promise<PublishedSlot[]> => mock.getPublishedSlots(),
  previewSlots: (
    input: SlotGeneratorInput,
  ): Promise<{ drafts: SlotDraft[]; overlaps: SlotDraft[] }> => mock.previewSlots(input),
  publishSlots: (input: SlotGeneratorInput): Promise<PublishedSlot[]> => mock.publishSlots(input),
  // No hospital-staff appointments routes on the backend yet.
  getHospitalAppointments: (): Promise<HospitalAppointment[]> => mock.getHospitalAppointments(),
  setAppointmentStatus: (
    appointmentId: string,
    status: 'completed' | 'missed',
  ): Promise<HospitalAppointment> => mock.setAppointmentStatus(appointmentId, status),

  /* lab staff */
  // No lab-staff router on the backend yet.
  getStaffLab: (): Promise<Lab | null> => mock.getStaffLab(),
  publishLab: (input: LabListingInput): Promise<Lab> => mock.publishLab(input),

  /* health authority */
  // No authority router on the backend yet.
  getAuthorityReports: (): Promise<AuthorityReport[]> => mock.getAuthorityReports(),
  setReportStatus: (
    reportId: string,
    status: BreedingReportStatus,
    note: string,
  ): Promise<AuthorityReport> => mock.setReportStatus(reportId, status, note),
  getTasks: (): Promise<PreventionTask[]> => mock.getTasks(),
  createTask: (input: PreventionTaskInput): Promise<PreventionTask> => mock.createTask(input),
  moveTask: (taskId: string, status: PreventionTaskStatus): Promise<PreventionTask> =>
    mock.moveTask(taskId, status),
  // No /audit/exports route on the backend yet.
  logExport: (what: string): Promise<{ ok: true }> => mock.logExport(what),

  /* administrator */
  // Backend's pending-staff list (GET /admin/staff/pending) and approve/reject actions return a
  // UserRead shape with no idDocument/submittedAt/organisation fields StaffSignup needs, so this
  // stays on mock rather than a shape adapter beyond this phase's scope.
  getSignups: (): Promise<StaffSignup[]> => mock.getSignups(),
  decideSignup: (signupId: string, approve: boolean, reason: string): Promise<StaffSignup> =>
    mock.decideSignup(signupId, approve, reason),
  // No admin-directory router on the backend yet.
  getDirectoryHospitals: (): Promise<DirectoryHospital[]> => mock.getDirectoryHospitals(),
  getDirectoryLabs: (): Promise<DirectoryLab[]> => mock.getDirectoryLabs(),
  getDirectoryUsers: (): Promise<DirectoryUser[]> => mock.getDirectoryUsers(),
  getDirectoryDonors: (): Promise<DirectoryDonor[]> => mock.getDirectoryDonors(),
  editDirectoryItem: (
    kind: DirectoryKind,
    id: string,
    input: DirectoryEditInput,
  ): Promise<{ id: string }> => mock.editDirectoryItem(kind, id, input),
  setDirectoryActive: (
    kind: DirectoryKind,
    id: string,
    active: boolean,
  ): Promise<{ id: string }> => mock.setDirectoryActive(kind, id, active),
  // No knowledge-sources router on the backend yet.
  getKnowledgeSources: (): Promise<KnowledgeSource[]> => mock.getKnowledgeSources(),
  saveKnowledgeSource: (
    sourceId: string | null,
    input: KnowledgeSourceInput,
  ): Promise<KnowledgeSource> => mock.saveKnowledgeSource(sourceId, input),
  removeKnowledgeSource: (sourceId: string): Promise<{ sourceId: string }> =>
    mock.removeKnowledgeSource(sourceId),
  // Backend route is /admin/forecasts/runs (plural "forecasts"), not /admin/forecast/runs.
  getForecastJobs: (): Promise<ForecastJob[]> =>
    USE_MOCK ? mock.getForecastJobs() : http('/admin/forecasts/runs'),
  // Backend route is /admin/forecasts/run (singular "run"), not /admin/forecast/runs.
  startForecastRun: (): Promise<ForecastJob> =>
    USE_MOCK ? mock.startForecastRun() : send('/admin/forecasts/run', 'POST'),
  // No admin analytics/audit routes on the backend yet.
  getAnalytics: (): Promise<Analytics | null> => mock.getAnalytics(),
  getAuditTrail: (): Promise<AuditEntry[]> => mock.getAuditTrail(),
};
