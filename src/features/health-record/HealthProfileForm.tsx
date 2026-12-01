import { useState } from 'react';
import { Save } from 'lucide-react';
import { useHealthProfile, useSaveHealthProfile } from '@/api/queries';
import type { BloodGroup, Disease, HealthProfile } from '@/api/types';
import { Button, Card, Select, Skeleton, useToast } from '@/components/ui';
import { DISEASES } from '@/features/triage/rules';
import { useLocale } from '@/lib/useLocale';

const BLOOD_GROUPS: BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

/** Blood group and disease being treated (FR41). */
export function HealthProfileForm() {
  const { t } = useLocale();
  const query = useHealthProfile();
  if (!query.data) {
    return (
      <Card title={t('healthRecord.profile.title')} titleAs="h2">
        <Skeleton className="h-10" />
      </Card>
    );
  }
  return <HealthProfileFormInner profile={query.data} />;
}

function HealthProfileFormInner({ profile }: { profile: HealthProfile }) {
  const { t } = useLocale();
  const toast = useToast();
  const save = useSaveHealthProfile();
  const [bloodGroup, setBloodGroup] = useState<BloodGroup | ''>(profile.bloodGroup ?? '');
  const [disease, setDisease] = useState<Disease | ''>(profile.diseaseBeingTreated ?? '');

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await save.mutateAsync({
        bloodGroup: bloodGroup === '' ? null : bloodGroup,
        diseaseBeingTreated: disease === '' ? null : disease,
      });
      toast({ tone: 'success', message: t('healthRecord.profile.saved') });
    } catch {
      toast({ tone: 'error', message: t('healthRecord.profile.saveError') });
    }
  };

  return (
    <Card title={t('healthRecord.profile.title')} titleAs="h2">
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Select
          label={t('healthRecord.profile.bloodGroup')}
          value={bloodGroup}
          onChange={(e) => setBloodGroup(e.target.value as BloodGroup)}
          placeholder={t('healthRecord.profile.selectBloodGroup')}
          options={BLOOD_GROUPS.map((group) => ({ value: group, label: group }))}
        />
        <Select
          label={t('healthRecord.profile.diseaseBeingTreated')}
          value={disease}
          onChange={(e) => setDisease(e.target.value as Disease)}
          placeholder={t('healthRecord.profile.selectDisease')}
          options={DISEASES.map((d) => ({ value: d, label: t(`disease.${d}`) }))}
        />
        <Button type="submit" leadingIcon={Save} loading={save.isPending} fullWidth>
          {t('healthRecord.profile.save')}
        </Button>
      </form>
    </Card>
  );
}
