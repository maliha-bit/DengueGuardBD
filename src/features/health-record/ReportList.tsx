import { useEffect, useState } from 'react';
import { ClipboardList, Download, FileText, Trash2 } from 'lucide-react';
import { useDeleteLabReport, useLabReportDownloadLink, useLabReports } from '@/api/queries';
import type { LabReport, ReportValueType } from '@/api/types';
import { QueryState } from '@/components/QueryState';
import { Button, Card, EmptyState, Modal, SkeletonCard, useToast } from '@/components/ui';
import { useLocale } from '@/lib/useLocale';
import type { ParsedReportValue } from './reportParsing';
import { ReportValuesForm } from './ReportValuesForm';

export interface PendingPrefill {
  reportId: string;
  values: Partial<Record<ReportValueType, ParsedReportValue>>;
}

/** Uploaded lab reports: view, download (15-minute signed link), delete, and edit values.
 * `pendingPrefill` (from a just-finished scan-and-upload) auto-expands that report's values
 * form with the scanned values already filled in, pending the user's review. */
export function ReportList({ pendingPrefill }: { pendingPrefill?: PendingPrefill | null }) {
  const { t, n, d } = useLocale();
  const toast = useToast();
  const query = useLabReports();
  const remove = useDeleteLabReport();
  const downloadLink = useLabReportDownloadLink();
  const [confirming, setConfirming] = useState<LabReport | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    if (pendingPrefill && Object.keys(pendingPrefill.values).length > 0) {
      setExpandedId(pendingPrefill.reportId);
    }
  }, [pendingPrefill]);

  const confirmDelete = async () => {
    if (!confirming) return;
    try {
      await remove.mutateAsync(confirming.reportId);
      setConfirming(null);
    } catch {
      toast({ tone: 'error', message: t('healthRecord.reports.deleteError') });
    }
  };

  const download = async (report: LabReport) => {
    try {
      const link = await downloadLink.mutateAsync(report.reportId);
      window.open(link.downloadUrl, '_blank');
    } catch {
      toast({ tone: 'error', message: t('healthRecord.reports.downloadError') });
    }
  };

  return (
    <Card title={t('healthRecord.reports.listTitle')} titleAs="h2" icon={FileText}>
      <QueryState
        query={query}
        skeleton={<SkeletonCard className="p-0" />}
        isEmpty={(reports) => reports.length === 0}
        empty={
          <EmptyState
            icon={FileText}
            title={t('healthRecord.reports.emptyTitle')}
            message={t('healthRecord.reports.emptyMessage')}
          />
        }
      >
        {(reports) => (
          <ul className="flex flex-col divide-y divide-brand-line">
            {reports.map((report) => (
              <li key={report.reportId} className="flex flex-col gap-3 py-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{report.labName}</p>
                    <p className="text-sm text-brand-muted">{d(report.testDate)}</p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={ClipboardList}
                    onClick={() =>
                      setExpandedId((id) => (id === report.reportId ? null : report.reportId))
                    }
                  >
                    {t(
                      report.values.length > 0
                        ? 'healthRecord.values.edit'
                        : 'healthRecord.values.add',
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={Download}
                    loading={downloadLink.isPending}
                    onClick={() => download(report)}
                  >
                    {t('healthRecord.reports.download')}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    iconOnly={Trash2}
                    aria-label={t('healthRecord.reports.deleteAria', { lab: report.labName })}
                    onClick={() => setConfirming(report)}
                  />
                </div>
                {report.values.length > 0 && (
                  <ul className="flex flex-wrap gap-2">
                    {report.values.map((value) => (
                      <li
                        key={value.valueId}
                        className="rounded-full bg-brand-canvas px-3 py-1 text-xs text-brand-muted"
                      >
                        {t('healthRecord.values.current', {
                          type: t(`healthRecord.valueTypes.${value.testType}`),
                          value: n(value.value),
                          unit: value.unit,
                        })}
                      </li>
                    ))}
                  </ul>
                )}
                {expandedId === report.reportId && (
                  <ReportValuesForm
                    report={report}
                    prefill={
                      pendingPrefill?.reportId === report.reportId
                        ? pendingPrefill.values
                        : undefined
                    }
                    onSaved={() => setExpandedId(null)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </QueryState>

      <Modal
        open={confirming !== null}
        onClose={() => setConfirming(null)}
        size="sm"
        title={t('healthRecord.reports.confirmTitle')}
        description={
          confirming
            ? t('healthRecord.reports.confirmBody', { lab: confirming.labName })
            : undefined
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirming(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              leadingIcon={Trash2}
              loading={remove.isPending}
              onClick={confirmDelete}
            >
              {t('healthRecord.reports.confirmDelete')}
            </Button>
          </>
        }
      />
    </Card>
  );
}
