import { RequireLogin } from '@/app/RequireLogin';
import { PageHeader } from '@/components/PageHeader';
import { useLocale } from '@/lib/useLocale';
import { HealthProfileForm } from './HealthProfileForm';

/** Personal health record: profile, lab reports and organ trends (FR41, FR42, FR44). */
export default function HealthRecordPage() {
  const { t } = useLocale();
  return (
    <RequireLogin title={t('healthRecord.title')} message={t('healthRecord.loginMessage')}>
      <PageHeader title={t('healthRecord.title')} subtitle={t('healthRecord.subtitle')} />
      <div className="flex flex-col gap-4">
        <HealthProfileForm />
      </div>
    </RequireLogin>
  );
}
