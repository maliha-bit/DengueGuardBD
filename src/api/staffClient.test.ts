import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
});

describe('staff endpoints with no backend route stay on mock', () => {
  it('never touch fetch when USE_MOCK is false', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch');
    const { staffApi } = await import('./staffClient');
    // allSettled: the demo session is a citizen, so most of these reject with a staff-role
    // check from the mock itself -- that's fine, this test only cares that none of them ever
    // reached fetch.
    await Promise.allSettled([
      staffApi.getStaffHospital(),
      staffApi.updateBeds({ generalAvailable: 10, icuAvailable: 2 }),
      staffApi.saveDoctor(null, { name: 'Dr. X', specialty: 'General', phone: '01700000000' }),
      staffApi.saveSchedule('d-1', []),
      staffApi.setDoctorActive('d-1', true),
      staffApi.getPublishedSlots(),
      staffApi.previewSlots({
        doctorId: 'd-1',
        from: '2026-01-01',
        to: '2026-01-02',
        slotMinutes: 30,
        capacity: 1,
      }),
      staffApi.publishSlots({
        doctorId: 'd-1',
        from: '2026-01-01',
        to: '2026-01-02',
        slotMinutes: 30,
        capacity: 1,
      }),
      staffApi.getHospitalAppointments(),
      staffApi.setAppointmentStatus('a-1', 'completed'),
      staffApi.getStaffLab(),
      staffApi.publishLab({
        name: 'Lab',
        nameBn: 'ল্যাব',
        address: 'addr',
        phone: '01700000000',
        homeCollection: false,
        weeklyHours: [],
        tests: [],
      }),
      staffApi.getAuthorityReports(),
      staffApi.setReportStatus('r-1', 'submitted', ''),
      staffApi.getTasks(),
      staffApi.createTask({
        title: 't',
        area: 'a',
        divisionId: 'dhaka',
        assignedTeam: 'team',
        dueDate: '2026-01-01',
        linkedReportId: null,
      }),
      staffApi.moveTask('t-1', 'open'),
      staffApi.logExport('x'),
      staffApi.getSignups(),
      staffApi.decideSignup('s-1', true, ''),
      staffApi.getDirectoryHospitals(),
      staffApi.getDirectoryLabs(),
      staffApi.getDirectoryUsers(),
      staffApi.getDirectoryDonors(),
      staffApi.editDirectoryItem('hospital', 'h-1', { name: 'x', nameBn: 'x', phone: 'x' }),
      staffApi.setDirectoryActive('hospital', 'h-1', true),
      staffApi.getKnowledgeSources(),
      staffApi.saveKnowledgeSource(null, {
        title: 't',
        publisher: 'p',
        url: 'https://x.example',
        reviewedOn: '2026-01-01',
      }),
      staffApi.removeKnowledgeSource('k-1'),
      staffApi.getAnalytics(),
      staffApi.getAuditTrail(),
    ]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe('admin forecast run paths', () => {
  it('getForecastJobs hits /admin/forecasts/runs (plural)', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(okJsonResponse([]));
    const { staffApi } = await import('./staffClient');
    await staffApi.getForecastJobs();
    expect(fetchSpy.mock.calls[0]![0]).toContain('/admin/forecasts/runs');
  });

  it('startForecastRun hits /admin/forecasts/run (singular)', async () => {
    vi.resetModules();
    const fetchSpy = vi.spyOn(global, 'fetch').mockResolvedValue(
      okJsonResponse({
        jobId: 'j-1',
        status: 'succeeded',
        progress: 1,
        startedAt: '2026-01-01T00:00:00Z',
        finishedAt: '2026-01-01T00:01:00Z',
        triggeredBy: 'u-1',
      }),
    );
    const { staffApi } = await import('./staffClient');
    await staffApi.startForecastRun();
    const call = fetchSpy.mock.calls[0]!;
    expect(call[0]).toContain('/admin/forecasts/run');
    expect(call[0]).not.toContain('/admin/forecasts/runs');
  });
});
