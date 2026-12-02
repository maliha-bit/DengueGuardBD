import { useState } from 'react';
import { RequireLogin } from '@/app/RequireLogin';
import { PageHeader } from '@/components/PageHeader';
import { useLocale } from '@/lib/useLocale';
import { HealthProfileForm } from './HealthProfileForm';
import { ReportList, type PendingPrefill } from './ReportList';
import { ReportUploadForm } from './ReportUploadForm';
import { TrendCharts } from './TrendCharts';

/** Personal health record: profile, lab reports and organ trends (FR41, FR42, FR44). */
export default function HealthRecordPage() {
  const { t } = useLocale();
  const [pendingPrefill, setPendingPrefill] = useState<PendingPrefill | null>(null);
  return (
    <RequireLogin title={t('healthRecord.title')} message={t('healthRecord.loginMessage')}>
      <PageHeader title={t('healthRecord.title')} subtitle={t('healthRecord.subtitle')} />
      <div className="flex flex-col gap-4">
        <HealthProfileForm />
        <ReportUploadForm
          onUploaded={(report, values) => setPendingPrefill({ reportId: report.reportId, values })}
        />
        <ReportList pendingPrefill={pendingPrefill} />
        <TrendCharts />
      </div>
    </RequireLogin>
  );
}
