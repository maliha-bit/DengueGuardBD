import { useId, useRef, useState } from 'react';
import { ScanLine, Upload } from 'lucide-react';
import { useUploadLabReport } from '@/api/queries';
import type { LabReport, ReportValueType } from '@/api/types';
import { Button, Card, Input, useToast } from '@/components/ui';
import { extractReportText } from '@/lib/ocr';
import { useLocale } from '@/lib/useLocale';
import { parseReportText, type ParsedReportValue } from './reportParsing';
import { validateReportFile, type ReportFileError } from './reportValueUtils';

type Prefill = Partial<Record<ReportValueType, ParsedReportValue>>;

/** Lab report upload: JPG/PNG/PDF up to 10 MB, content-sniffed client-side first (FR42).
 * Scanning the file (OCR for photos, pdf.js for PDFs) only ever prefills the values form
 * after upload — the user still reviews and confirms every field before saving (FR43). */
export function ReportUploadForm({
  onUploaded,
}: {
  onUploaded?: (report: LabReport, prefill: Prefill) => void;
}) {
  const { t } = useLocale();
  const toast = useToast();
  const upload = useUploadLabReport();
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<ReportFileError | null>(null);
  const [testDate, setTestDate] = useState('');
  const [labName, setLabName] = useState('');
  const [scanning, setScanning] = useState(false);
  const [prefill, setPrefill] = useState<Prefill>({});

  const onFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    setPrefill({});
    if (!selected) {
      setFile(null);
      setFileError(null);
      return;
    }
    const error = await validateReportFile(selected);
    setFileError(error);
    setFile(error ? null : selected);
  };

  const scanFile = async () => {
    if (!file) return;
    setScanning(true);
    try {
      const text = await extractReportText(file);
      setPrefill(parseReportText(text));
    } catch {
      setPrefill({});
    } finally {
      setScanning(false);
    }
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file || fileError) return;
    try {
      const report = await upload.mutateAsync({ file, testDate, labName });
      toast({ tone: 'success', message: t('healthRecord.reports.uploaded') });
      onUploaded?.(report, prefill);
      setFile(null);
      setFileError(null);
      setTestDate('');
      setLabName('');
      setPrefill({});
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch {
      toast({ tone: 'error', message: t('healthRecord.reports.uploadError') });
    }
  };

  return (
    <Card title={t('healthRecord.reports.uploadTitle')} titleAs="h2" icon={Upload}>
      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={fileInputId} className="text-sm font-medium">
            {t('healthRecord.reports.file')}
          </label>
          <input
            ref={fileInputRef}
            id={fileInputId}
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            onChange={onFileChange}
            className="text-sm"
          />
          <p className="text-xs text-brand-muted">{t('healthRecord.reports.fileHint')}</p>
          {fileError && (
            <p role="alert" className="text-sm font-medium text-[#8E1F23]">
              {t(`healthRecord.reports.fileErrors.${fileError}`)}
            </p>
          )}
        </div>

        {file && !fileError && (
          <div className="flex flex-col gap-1.5">
            <Button
              type="button"
              variant="secondary"
              leadingIcon={ScanLine}
              loading={scanning}
              onClick={scanFile}
            >
              {t('healthRecord.reports.scanButton')}
            </Button>
            {scanning && (
              <p role="status" className="text-xs text-brand-muted">
                {t('healthRecord.reports.scanning')}
              </p>
            )}
          </div>
        )}

        <Input
          type="date"
          label={t('healthRecord.reports.testDate')}
          value={testDate}
          onChange={(e) => setTestDate(e.target.value)}
        />

        <Input
          label={t('healthRecord.reports.labName')}
          value={labName}
          onChange={(e) => setLabName(e.target.value)}
        />

        <Button type="submit" leadingIcon={Upload} loading={upload.isPending} fullWidth>
          {t('healthRecord.reports.upload')}
        </Button>
      </form>
    </Card>
  );
}
