/**
 * API types. Entity names follow the SRS ERD (USER, FORECAST, HOSPITAL, BED_AVAILABILITY,
 * SLOT, APPOINTMENT, NOTIFICATION). Triage, fever-log and checklist types are frontend-only
 * records until the backend schema exists. Fields will be aligned with the FastAPI schema later.
 */

/** Text that the API returns in both languages. */
export interface LocalizedText {
  en: string;
  bn: string;
}

export type RiskLevel = 'low' | 'medium' | 'high';

export type Disease = 'dengue' | 'chikungunya' | 'malaria';

export type ReportValueType =
  | 'platelet_count' | 'haematocrit' | 'wbc' | 'haemoglobin'
  | 'alt' | 'ast' | 'bilirubin'
  | 'creatinine' | 'urea';
export type ReportValueCategory = 'blood' | 'liver' | 'kidney';
export type RangeStatus = 'within' | 'above' | 'below';

export interface HealthProfile {
  bloodGroup: BloodGroup | null;
  diseaseBeingTreated: Disease | null;
  updatedAt: string | null;
}
export type HealthProfileInput = Pick<HealthProfile, 'bloodGroup' | 'diseaseBeingTreated'>;

export interface LabReportValue {
  valueId: string;
  testType: ReportValueType;
  value: number;
  unit: string;
  normalRangeLow: number;
  normalRangeHigh: number;
}
export type LabReportValueInput = Omit<LabReportValue, 'valueId'>;

export interface LabReport {
  reportId: string;
  testDate: string;
  labName: string;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
  values: LabReportValue[];
}

export interface ReportDownloadLink {
  downloadUrl: string;
  expiresAt: string;
}

export interface TrendPoint {
  reportId: string;
  testDate: string;
  value: number;
  status: RangeStatus;
  changeFromPrevious: number | null;
}
export interface TrendSeries {
  testType: ReportValueType;
  unit: string;
  normalRangeLow: number;
  normalRangeHigh: number;
  points: TrendPoint[];
}
export interface TrendGroup {
  category: ReportValueCategory;
  series: TrendSeries[];
}

export interface ReportExplanationSection {
  testType: ReportValueType;
  category: ReportValueCategory;
  status: RangeStatus;
  changeFromPrevious: number | null;
  text: LocalizedText;
}
export interface ReportExplanation {
  reportId: string;
  urgent: boolean;
  urgentMessage: LocalizedText | null;
  sections: ReportExplanationSection[];
  guidance: LocalizedText | null;
  disclaimer: LocalizedText;
}

export type DivisionId =
  'dhaka' | 'chattogram' | 'khulna' | 'rajshahi' | 'barishal' | 'sylhet' | 'rangpur' | 'mymensingh';

export interface District {
  districtId: string;
  name: LocalizedText;
  /** Map position [lat, lng] (district town). */
  center: [number, number];
}

export interface Division {
  divisionId: DivisionId;
  name: LocalizedText;
  /** Map position [lat, lng] (divisional headquarters). */
  center: [number, number];
  districts: District[];
}

export type Role = 'citizen' | 'donor' | 'hospital_staff' | 'lab_staff' | 'authority' | 'admin';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface NotificationPreferences {
  appointmentReminders: boolean;
  donorRequests: boolean;
  reportUpdates: boolean;
}

/** USER */
export interface User {
  userId: string;
  name: LocalizedText;
  role: Role;
  divisionId: DivisionId;
  districtId: string;
  email: string;
  phone: string;
  /** UI language, kept with the account (also mirrored in i18next). */
  language: 'en' | 'bn';
  /** Divisions the user receives risk-change alerts for. */
  alertDivisions: DivisionId[];
  notificationPrefs: NotificationPreferences;
  /** Staff accounts only: an admin must approve them before they see their portal. */
  approvalStatus?: ApprovalStatus;
  /** Staff accounts only: the hospital or lab they work for. */
  organisationId?: string;
}

/** Editable account fields (UC: edit profile). Name is plain text (a person's own name). */
export interface ProfileInput {
  name: string;
  email: string;
  phone: string;
  divisionId: DivisionId;
  districtId: string;
}

export interface PasswordChangeInput {
  currentPassword: string;
  newPassword: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  name: string;
  email: string;
  password: string;
  phone?: string;
  divisionId: DivisionId;
  districtId: string;
  language: 'en' | 'bn';
}

/** FORECAST — one division, one target day. */
export interface Forecast {
  forecastId: string;
  divisionId: DivisionId;
  /** ISO date (yyyy-mm-dd) the forecast is for. */
  targetDate: string;
  predictedCases: number;
  riskLevel: RiskLevel;
  /** ISO timestamp the model run produced this forecast. */
  generatedAt: string;
}

/** Latest 7-day forecast run for all divisions. */
export interface ForecastRun {
  generatedAt: string;
  /** The 7 target dates, in order. */
  days: string[];
  forecasts: Forecast[];
}

/** HOSPITAL */
export type HospitalType = 'government' | 'private';

export interface Hospital {
  hospitalId: string;
  name: LocalizedText;
  type: HospitalType;
  divisionId: DivisionId;
  districtId: string;
  district: LocalizedText;
  address: LocalizedText;
  /** E.164 phone number for tel: links. */
  phone: string;
  /** [lat, lng] */
  location: [number, number];
  /** Has a 24-hour emergency department. */
  hasEmergency: boolean;
}

/** Hospital with its latest bed availability (search results). */
export interface HospitalSummary {
  hospital: Hospital;
  beds: BedAvailability;
}

/** BED_AVAILABILITY */
export interface BedAvailability {
  hospitalId: string;
  generalTotal: number;
  generalAvailable: number;
  icuTotal: number;
  icuAvailable: number;
  updatedAt: string;
}

/** Division-level bed totals for the dashboard. */
export interface BedSummary {
  divisionId: DivisionId;
  hospitalCount: number;
  generalAvailable: number;
  icuAvailable: number;
  /** Oldest update among the hospitals counted (for the freshness label). */
  updatedAt: string;
}

/** 0 = Sunday … 6 = Saturday (JavaScript Date.getDay). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface Doctor {
  doctorId: string;
  hospitalId: string;
  name: LocalizedText;
  specialty: LocalizedText;
  availableDays: Weekday[];
}

/** SLOT — one consultation session with a fixed number of serial places. */
export interface Slot {
  slotId: string;
  doctorId: string;
  hospitalId: string;
  start: string;
  capacity: number;
  booked: number;
}

export type AppointmentStatus = 'booked' | 'cancelled' | 'completed' | 'missed';

/** APPOINTMENT */
export interface Appointment {
  appointmentId: string;
  userId: string;
  status: AppointmentStatus;
  serialNo: number;
  patientName: string;
  slot: Slot;
  doctor: Doctor;
  hospital: Hospital;
}

/** NOTIFICATION */
export interface Notification {
  notificationId: string;
  kind: 'risk_alert' | 'appointment' | 'donor_request';
  title: LocalizedText;
  body: LocalizedText;
  createdAt: string;
  read: boolean;
}

export type TrendPeriod = 'weekly' | 'monthly';

export interface CaseTrendPoint {
  /** ISO date: a day (weekly) or the first day of a month (monthly). */
  date: string;
  cases: number;
  /** true when the value is a model forecast rather than a reported count. */
  isForecast: boolean;
}

export interface CaseTrend {
  divisionId: DivisionId;
  period: TrendPeriod;
  points: CaseTrendPoint[];
}

export type DriverFactor = 'rainfall' | 'humidity' | 'temperature' | 'sunshine';
export type DriverUnit = 'mm' | 'percent' | 'celsius' | 'hours';

/** One weather factor behind a division's forecast. */
export interface ForecastDriver {
  factor: DriverFactor;
  value: number;
  unit: DriverUnit;
  /** Whether this factor pushes the forecast risk up or down. */
  direction: 'raises' | 'lowers';
  weight: 'strong' | 'moderate' | 'weak';
}

export interface DivisionDrivers {
  divisionId: DivisionId;
  /** Ordered by influence, strongest first. */
  drivers: ForecastDriver[];
  observedAt: string;
}

export type ForecastBasis = 'model_forecast' | 'aedes_risk' | 'high_risk_area';

export interface DiseaseRiskRow {
  disease: Disease;
  riskLevel: RiskLevel;
  basis: ForecastBasis;
}

export interface DivisionDiseaseSummary {
  divisionId: DivisionId;
  diseases: DiseaseRiskRow[];
}

export interface PreventionTip {
  tipId: string;
  text: LocalizedText;
}

/* ---------- Symptom checker (UC14) ---------- */

export type AgeGroup = 'under5' | 'child' | 'adult' | 'senior';
export type FeverDays = 'none' | 'oneToTwo' | 'threeToFive' | 'sixPlus';
export type Symptom = 'headache' | 'eyePain' | 'bodyAche' | 'rash' | 'nausea';
export type WarningSign =
  | 'bellyPain'
  | 'vomiting'
  | 'bleeding'
  | 'bloodInVomitOrStool'
  | 'drowsiness'
  | 'coldClammySkin'
  | 'lowUrine'
  | 'severeJointPain'
  | 'highFever'
  | 'rash'
  | 'confusion'
  | 'chillsAndHighFever'
  | 'recentTravelChattogramHills';
export type RiskFactor = 'pregnancy' | 'chronicIllness';

export interface TriageAnswers {
  disease: Disease;
  ageGroup: AgeGroup;
  feverDays: FeverDays;
  symptoms: Symptom[];
  warningSigns: WarningSign[];
  riskFactors: RiskFactor[];
}

export type TriageOutcome = 'monitor' | 'doctor' | 'emergency';

/** Last symptom-check result, saved for logged-in users only. */
export interface TriageResult {
  resultId: string;
  userId: string;
  outcome: TriageOutcome;
  answers: TriageAnswers;
  createdAt: string;
}

/* ---------- Fever and fluid log (UC16) ---------- */

export type UrineOutput = 'normal' | 'less';

export interface FeverLogEntry {
  entryId: string;
  userId: string;
  disease: Disease;
  /** yyyy-mm-dd */
  date: string;
  /** Always stored in °C. */
  temperatureC: number;
  /** Glasses (~250 ml). */
  fluidGlasses: number;
  urine: UrineOutput;
  warningSigns: WarningSign[];
}

export type FeverLogInput = Omit<FeverLogEntry, 'entryId' | 'userId'>;

/* ---------- Prevention checklist (UC15) ---------- */

export interface PreventionChecklist {
  /** Ids of ticked checklist items. */
  checked: string[];
  updatedAt: string;
}

/* ---------- Labs (LAB, LAB_TEST) ---------- */

export type LabTestCode =
  | 'ns1' | 'igm_igg' | 'cbc'
  | 'malaria_rdt' | 'malaria_blood_film'
  | 'chikungunya_igm' | 'chikungunya_rt_pcr'
  | 'liver_function_test' | 'kidney_function_test';

/** LAB_TEST */
export interface LabTest {
  testId: string;
  labId: string;
  code: LabTestCode;
  /** Simulated lowest price in BDT, as reported by the lab. */
  priceBdt: number;
  /** Simulated highest price in BDT (e.g. home collection or urgent report). */
  priceMaxBdt: number;
  /** Typical time until the report is ready. */
  turnaroundHours: number;
}

/** LAB */
export interface Lab {
  labId: string;
  name: LocalizedText;
  type: HospitalType;
  divisionId: DivisionId;
  districtId: string;
  district: LocalizedText;
  address: LocalizedText;
  phone: string;
  location: [number, number];
  homeCollection: boolean;
  /** Daily opening hours ("08:00"–"22:00"); null = open 24 hours. */
  openingHours: { opens: string; closes: string } | null;
  /** Hours per weekday (0 = Sunday), set by lab staff. When present, openingHours is today's. */
  weeklyHours?: DayHours[];
  /** When the lab last updated its tests and prices. */
  updatedAt: string;
  tests: LabTest[];
}

/* ---------- Chatbot (UC18–UC20) ---------- */

export type ChatLang = 'en' | 'bn';
export type ChatSource = 'dghs' | 'who';

export interface ChatAnswer {
  answerId: string;
  /** Already in the reply language. */
  text: string;
  sources: ChatSource[];
}

export type ChatTool =
  | { kind: 'hospitals'; divisionId: DivisionId; hospitalIds: string[] }
  /** Empty divisionIds = "highest risk today". */
  | { kind: 'risk'; divisionIds: DivisionId[] }
  | { kind: 'labs'; divisionId: DivisionId; labIds: string[] }
  | {
      kind: 'booking';
      divisionId: DivisionId;
      /** Null when no free slot was found in the next 7 days. */
      suggestion: { hospital: Hospital; doctor: Doctor; slot: Slot } | null;
    };

/** Sent with each question so answers can use the user's division and UI language. */
export interface ChatContext {
  divisionId: DivisionId;
  /** UI language, used when the text has no letters. */
  uiLang: ChatLang;
}

/** What the chat service returns for one question. Both null = "not sure" fallback. */
export interface ChatReply {
  lang: ChatLang;
  answer: ChatAnswer | null;
  tool: ChatTool | null;
}

export type RedFlagId =
  | 'bleeding'
  | 'bellyPain'
  | 'vomiting'
  | 'drowsiness'
  | 'breathing'
  | 'coldSkin'
  | 'fainting'
  | 'lowUrine'
  | 'severeJointPain'
  | 'chillsAndFever'
  | 'recentTravelEndemic';

export type ChatContent =
  | { type: 'user'; text: string }
  | { type: 'reply'; answer: ChatAnswer | null; tool: ChatTool | null }
  | { type: 'redFlag'; flags: RedFlagId[] }
  | { type: 'error'; question: string }
  | { type: 'reportExplanation'; explanation: ReportExplanation | null }
  | { type: 'loginRequired' };

export type ChatFeedback = 'up' | 'down';

export interface ChatMessage {
  messageId: string;
  role: 'user' | 'assistant';
  createdAt: string;
  /** Language of the message (assistant replies follow the user's language). */
  lang: ChatLang;
  content: ChatContent;
  feedback?: ChatFeedback;
}

/* ---------- Blood / platelet donors (DONOR_PROFILE, DONOR_REQUEST) ---------- */

export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';
export type DonationType = 'whole_blood' | 'platelets' | 'both';

/** DONOR_PROFILE — the donor's own view (includes their phone). */
export interface DonorProfile {
  donorId: string;
  userId: string;
  name: LocalizedText;
  bloodGroup: BloodGroup;
  donationType: DonationType;
  divisionId: DivisionId;
  districtId: string;
  district: LocalizedText;
  /** yyyy-mm-dd, or null if never donated. */
  lastDonationDate: string | null;
  phone: string;
  /** Contact is shared only after the donor accepts a request. */
  shareAfterAccept: boolean;
  available: boolean;
  lastActiveAt: string;
}

export type DonorProfileInput = Pick<
  DonorProfile,
  'bloodGroup' | 'donationType' | 'districtId' | 'lastDonationDate' | 'phone' | 'shareAfterAccept'
>;

/** Public donor card: the phone is masked by the API (e.g. 01XXX-XXX-123). */
export type DonorListing = Omit<DonorProfile, 'phone' | 'userId' | 'shareAfterAccept'> & {
  maskedPhone: string;
};

export type DonorRequestStatus = 'sent' | 'accepted' | 'declined' | 'fulfilled' | 'expired';

export interface DonorRequestInput {
  donorId: string;
  patientBloodGroup: BloodGroup;
  hospitalId: string;
  unitsNeeded: number;
  /** ISO timestamp. */
  neededBy: string;
  contactPhone: string;
  note: string;
}

/** DONOR_REQUEST */
export interface DonorRequest extends Omit<DonorRequestInput, 'contactPhone'> {
  requestId: string;
  requesterId: string;
  requesterName: LocalizedText;
  hospital: Hospital;
  donor: DonorListing;
  status: DonorRequestStatus;
  createdAt: string;
  respondedAt: string | null;
  closedAt: string | null;
  /** Donor's phone — only present once the donor has accepted. */
  donorPhone: string | null;
  /** Requester's phone — only present for the donor once they have accepted. */
  contactPhone: string | null;
}

export type MisuseReason = 'fake' | 'spam' | 'abusive' | 'payment' | 'other';

/* ---------- Breeding-site reports (BREEDING_REPORT) ---------- */

export type BreedingSiteType = 'standing_water' | 'drain' | 'tyres' | 'construction' | 'other';
export type BreedingReportStatus = 'submitted' | 'under_review' | 'action_taken' | 'rejected';

export interface BreedingReportInput {
  /** Data URL of the photo (mock); the backend will take a file upload. */
  photoUrl: string | null;
  location: [number, number];
  areaName: string;
  siteType: BreedingSiteType;
  note: string;
}

/** BREEDING_REPORT */
export interface BreedingReport extends BreedingReportInput {
  reportId: string;
  /** Note from the health authority (e.g. the reason for a rejection). */
  statusNote?: string;
  /** Reference number shown to the citizen, e.g. BR-2026-000123. */
  reference: string;
  userId: string;
  status: BreedingReportStatus;
  createdAt: string;
  updatedAt: string;
}

/** One weekday's lab hours: "closed", "24h", or a time range. */
export type DayHours =
  { kind: 'closed' } | { kind: 'allDay' } | { kind: 'hours'; opens: string; closes: string };

/* ---------- Staff portals (Phase 10) ---------- */

export type StaffRole = Extract<Role, 'hospital_staff' | 'lab_staff' | 'authority' | 'admin'>;

/** A staff sign-up waiting for (or decided by) an administrator. */
export interface StaffSignup {
  signupId: string;
  userId: string;
  name: LocalizedText;
  role: StaffRole;
  organisation: LocalizedText;
  /** File name of the uploaded ID document (mock). */
  idDocument: string;
  status: ApprovalStatus;
  submittedAt: string;
  decidedAt: string | null;
  rejectReason: string | null;
}

/** A time range on one weekday, "HH:mm". */
export interface TimeRange {
  start: string;
  end: string;
}

/** Weekly schedule of a doctor: time ranges per weekday. */
export interface WeeklyScheduleDay {
  day: Weekday;
  ranges: TimeRange[];
}

/** Staff view of a doctor (with phone, status and weekly schedule). */
export interface StaffDoctor extends Doctor {
  phone: string;
  active: boolean;
  schedule: WeeklyScheduleDay[];
}

export interface StaffDoctorInput {
  name: string;
  specialty: string;
  phone: string;
}

/** SLOT as published by hospital staff (start + end). */
export interface PublishedSlot extends Slot {
  end: string;
}

/** A slot the generator proposes (not yet saved). */
export interface SlotDraft {
  doctorId: string;
  start: string;
  end: string;
  capacity: number;
}

export interface SlotGeneratorInput {
  doctorId: string;
  /** yyyy-mm-dd */
  from: string;
  /** yyyy-mm-dd */
  to: string;
  slotMinutes: number;
  capacity: number;
}

/** Hospital-side appointment row (APPOINTMENT for one hospital and day). */
export interface HospitalAppointment {
  appointmentId: string;
  serialNo: number;
  patientName: string;
  doctorId: string;
  doctorName: LocalizedText;
  start: string;
  status: AppointmentStatus;
}

export interface BedUpdateInput {
  generalAvailable: number;
  icuAvailable: number;
}

/** Hospital record for the staff portal. */
export interface StaffHospital {
  hospital: Hospital;
  beds: BedAvailability;
}

export interface LabListingInput {
  name: string;
  nameBn: string;
  address: string;
  phone: string;
  homeCollection: boolean;
  weeklyHours: DayHours[];
  tests: Array<{ code: LabTestCode; priceBdt: number; priceMaxBdt: number }>;
}

/** Breeding report as the health authority sees it (with area info). */
export interface AuthorityReport extends BreedingReport {
  divisionId: DivisionId;
  districtId: string;
  district: LocalizedText;
}

export type PreventionTaskStatus = 'open' | 'in_progress' | 'completed' | 'cancelled';
/** Board column: the stored status, or "overdue" (derived). */
export type TaskColumn = PreventionTaskStatus | 'overdue';

/** PREVENTION_TASK */
export interface PreventionTask {
  taskId: string;
  title: string;
  area: string;
  divisionId: DivisionId;
  assignedTeam: string;
  /** yyyy-mm-dd */
  dueDate: string;
  linkedReportId: string | null;
  status: PreventionTaskStatus;
  createdAt: string;
  updatedAt: string;
}

export type PreventionTaskInput = Pick<
  PreventionTask,
  'title' | 'area' | 'divisionId' | 'assignedTeam' | 'dueDate' | 'linkedReportId'
>;

/** A source the chatbot answers from. */
export interface KnowledgeSource {
  sourceId: string;
  title: string;
  publisher: string;
  url: string;
  /** yyyy-mm-dd */
  reviewedOn: string;
}

export type KnowledgeSourceInput = Omit<KnowledgeSource, 'sourceId'>;

export type ForecastJobStatus = 'running' | 'succeeded' | 'failed';

/** One run of the forecast model. */
export interface ForecastJob {
  jobId: string;
  status: ForecastJobStatus;
  /** 0–1 */
  progress: number;
  startedAt: string;
  finishedAt: string | null;
  triggeredBy: string;
}

export type AuditAction =
  | 'beds_update'
  | 'doctor_create'
  | 'doctor_update'
  | 'doctor_deactivate'
  | 'doctor_activate'
  | 'schedule_update'
  | 'slots_publish'
  | 'appointment_completed'
  | 'appointment_missed'
  | 'lab_publish'
  | 'report_status'
  | 'task_create'
  | 'task_move'
  | 'signup_approve'
  | 'signup_reject'
  | 'hospital_update'
  | 'hospital_deactivate'
  | 'hospital_activate'
  | 'lab_update'
  | 'lab_deactivate'
  | 'lab_activate'
  | 'user_update'
  | 'user_deactivate'
  | 'user_activate'
  | 'donor_update'
  | 'donor_deactivate'
  | 'donor_activate'
  | 'source_create'
  | 'source_update'
  | 'source_delete'
  | 'forecast_run'
  | 'export_csv';

export interface AuditEntry {
  auditId: string;
  actorName: LocalizedText;
  actorRole: Role;
  action: AuditAction;
  /** What the action was done to, e.g. a hospital name. */
  target: LocalizedText;
  createdAt: string;
}

export interface DirectoryHospital {
  hospital: Hospital;
  active: boolean;
}

export interface DirectoryLab {
  lab: Lab;
  active: boolean;
}

export interface DirectoryUser {
  userId: string;
  name: LocalizedText;
  role: Role;
  divisionId: DivisionId;
  phone: string;
  active: boolean;
  createdAt: string;
}

export interface DirectoryDonor {
  donor: DonorListing;
  active: boolean;
}

export interface DirectoryEditInput {
  name: string;
  nameBn: string;
  phone: string;
}

export type DirectoryKind = 'hospital' | 'lab' | 'user' | 'donor';

export interface DailyCount {
  /** yyyy-mm-dd */
  date: string;
  count: number;
}

export interface Analytics {
  usersByRole: Array<{ role: Role; count: number }>;
  appointmentsPerDay: DailyCount[];
  reportsByStatus: Array<{ status: BreedingReportStatus; count: number }>;
  chatQuestionsPerDay: DailyCount[];
  redFlagAlertsPerDay: DailyCount[];
}
