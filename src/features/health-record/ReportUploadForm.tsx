import { useId, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { useUploadLabReport } from '@/api/queries';
import { Button, Card, Input, useToast } from '@/components/ui';
import { useLocale } from '@/lib/useLocale';
import { validateReportFile, type ReportFileError } from './reportValueUtils';

/** Lab report upload: JPG/PNG/PDF up to 10 MB, content-sniffed client-side first (FR42). */
export function ReportUploadForm() {
  const { t } = useLocale();
  const toast = useToast();
  const upload = useUploadLabReport();
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<ReportFileError | null>(null);
  const [testDate, setTestDate] = useState('');
  const [labName, setLabName] = useState('');

  const onFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0] ?? null;
    if (!selected) {
      setFile(null);
      setFileError(null);
      return;
    }
    const error = await validateReportFile(selected);
    setFileError(error);
    setFile(error ? null : selected);
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file || fileError) return;
    try {
      await upload.mutateAsync({ file, testDate, labName });
      toast({ tone: 'success', message: t('healthRecord.reports.uploaded') });
      setFile(null);
      setFileError(null);
      setTestDate('');
      setLabName('');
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
