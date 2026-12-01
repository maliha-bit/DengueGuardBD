import { ClipboardList, FileText, Stethoscope, Thermometer } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useChecklist, useFeverLog, useLabReports, useLastTriageResult } from '@/api/queries';
import type { Role, TriageOutcome } from '@/api/types';
import { Disclaimer } from '@/components/Disclaimer';
import { QueryState } from '@/components/QueryState';
import {
  Badge,
  type BadgeTone,
  buttonClasses,
  Card,
  EmptyState,
  SkeletonCard,
} from '@/components/ui';
import { CHECKLIST_ITEMS } from '@/features/homecare/content';
import { isStaffRole } from '@/lib/access';
import { cn } from '@/lib/cn';
import { useLocale } from '@/lib/useLocale';

const OUTCOME_TONE: Record<TriageOutcome, BadgeTone> = {
  monitor: 'lime',
  doctor: 'lavender',
  emergency: 'emergency',
};

/** Read-only summary of the citizen's symptom checks, fever log and prevention checklist. */
export function HealthRecordSection({ role }: { role: Role }) {
  const { t } = useLocale();

  if (isStaffRole(role)) {
    return (
      <Card title={t('profile.healthRecord.title')} titleAs="h2" icon={Stethoscope}>
        <p className="text-sm text-brand-muted">{t('profile.healthRecord.staffNotice')}</p>
      </Card>
    );
  }

  return (
    <section aria-labelledby="health-record-heading">
      <h2 id="health-record-heading" className="mb-1 text-lg font-semibold">
        {t('profile.healthRecord.title')}
      </h2>
      <p className="mb-4 text-sm text-brand-muted">{t('profile.healthRecord.subtitle')}</p>
      <div className="grid gap-4 md:grid-cols-3">
        <TriageCard />
        <FeverLogCard />
        <ChecklistCard />
        <ReportsCard />
      </div>
      <Disclaimer className="mt-4" />
    </section>
  );
}

function TriageCard() {
  const { t, d } = useLocale();
  const query = useLastTriageResult(true);
  return (
    <Card title={t('profile.healthRecord.triage.title')} titleAs="h3" icon={Stethoscope}>
      <QueryState
        query={query}
        skeleton={<SkeletonCard className="p-0" />}
        empty={
          <EmptyState
            compact
            icon={Stethoscope}
            title={t('profile.healthRecord.triage.emptyTitle')}
            message={t('profile.healthRecord.triage.emptyMessage')}
            action={
              <Link to="/symptoms" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
                {t('profile.healthRecord.triage.cta')}
              </Link>
            }
          />
        }
      >
        {(result) => (
          <div className="flex flex-col items-start gap-2">
            <Badge tone={OUTCOME_TONE[result.outcome]}>
              {t(`triage.result.${result.outcome}.title`)}
            </Badge>
            <p className="text-xs text-brand-muted">
              {d(result.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
            <Link
              to="/symptoms"
              className={cn(buttonClasses({ variant: 'secondary', size: 'sm' }), 'mt-1')}
            >
              {t('profile.healthRecord.triage.cta')}
            </Link>
          </div>
        )}
      </QueryState>
    </Card>
  );
}

function FeverLogCard() {
  const { t, n, d } = useLocale();
  const query = useFeverLog(true);
  return (
    <Card title={t('profile.healthRecord.feverLog.title')} titleAs="h3" icon={Thermometer}>
      <QueryState
        query={query}
        skeleton={<SkeletonCard className="p-0" />}
        isEmpty={(entries) => entries.length === 0}
        empty={
          <EmptyState
            compact
            icon={Thermometer}
            title={t('profile.healthRecord.feverLog.emptyTitle')}
            message={t('profile.healthRecord.feverLog.emptyMessage')}
            action={
              <Link
                to="/fever-log"
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                {t('profile.healthRecord.feverLog.cta')}
              </Link>
            }
          />
        }
      >
        {(entries) => {
          const latest = entries[0];
          if (!latest) return null;
          return (
            <div className="flex flex-col items-start gap-2">
              <p className="text-sm font-medium">
                {t('profile.healthRecord.feverLog.latest', {
                  date: d(latest.date, { day: 'numeric', month: 'short' }),
                  temp: n(latest.temperatureC, { maximumFractionDigits: 1 }),
                })}
              </p>
              <p className="text-xs text-brand-muted">
                {t('profile.healthRecord.feverLog.entryCount', { count: entries.length })}
              </p>
              <Link
                to="/fever-log"
                className={cn(buttonClasses({ variant: 'secondary', size: 'sm' }), 'mt-1')}
              >
                {t('profile.healthRecord.feverLog.cta')}
              </Link>
            </div>
          );
        }}
      </QueryState>
    </Card>
  );
}

function ReportsCard() {
  const { t } = useLocale();
  const query = useLabReports();
  return (
    <Card title={t('profile.healthRecord.reports.title')} titleAs="h3" icon={FileText}>
      <QueryState
        query={query}
        skeleton={<SkeletonCard className="p-0" />}
        isEmpty={(reports) => reports.length === 0}
        empty={
          <EmptyState
            compact
            icon={FileText}
            title={t('profile.healthRecord.reports.emptyTitle')}
            message={t('profile.healthRecord.reports.emptyMessage')}
            action={
              <Link
                to="/health-record"
                className={buttonClasses({ variant: 'secondary', size: 'sm' })}
              >
                {t('profile.healthRecord.reports.cta')}
              </Link>
            }
          />
        }
      >
        {(reports) => (
          <div className="flex flex-col items-start gap-2">
            <p className="text-sm font-medium">
              {t('profile.healthRecord.reports.reportCount', { count: reports.length })}
            </p>
            <Link
              to="/health-record"
              className={cn(buttonClasses({ variant: 'secondary', size: 'sm' }), 'mt-1')}
            >
              {t('profile.healthRecord.reports.cta')}
            </Link>
          </div>
        )}
      </QueryState>
    </Card>
  );
}

function ChecklistCard() {
  const { t } = useLocale();
  const query = useChecklist(true);
  const total = CHECKLIST_ITEMS.length;
  return (
    <Card title={t('profile.healthRecord.checklist.title')} titleAs="h3" icon={ClipboardList}>
      <QueryState query={query} skeleton={<SkeletonCard className="p-0" />} empty={null}>
        {(list) => (
          <div className="flex flex-col items-start gap-2">
            <p className="text-2xl font-semibold">
              {t('profile.healthRecord.checklist.progress', {
                done: list.checked.length,
                total,
              })}
            </p>
            <Link
              to="/home-care"
              className={cn(buttonClasses({ variant: 'secondary', size: 'sm' }), 'mt-1')}
            >
              {t('profile.healthRecord.checklist.cta')}
            </Link>
          </div>
        )}
      </QueryState>
    </Card>
  );
}
