import { useState } from 'react';
import { Save } from 'lucide-react';
import { useSaveLabReportValues } from '@/api/queries';
import type { LabReport, LabReportValueInput, ReportValueCategory, ReportValueType } from '@/api/types';
import { Button, Input, useToast } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useLocale } from '@/lib/useLocale';
import type { ParsedReportValue } from './reportParsing';
import { DEFAULT_NORMAL_RANGE, DEFAULT_UNIT, REPORT_VALUE_CATEGORY } from './reportValueUtils';

const CATEGORY_ORDER: ReportValueCategory[] = ['blood', 'liver', 'kidney'];
const TYPE_ORDER = Object.keys(REPORT_VALUE_CATEGORY) as ReportValueType[];

interface RowState {
  included: boolean;
  value: string;
  unit: string;
  low: string;
  high: string;
}

function initialRows(
  report: LabReport,
  prefill?: Partial<Record<ReportValueType, ParsedReportValue>>,
): Record<ReportValueType, RowState> {
  const rows = {} as Record<ReportValueType, RowState>;
  for (const testType of TYPE_ORDER) {
    const existing = report.values.find((v) => v.testType === testType);
    const scanned = prefill?.[testType];
    const [defaultLow, defaultHigh] = DEFAULT_NORMAL_RANGE[testType];
    if (existing) {
      rows[testType] = {
        included: true,
        value: String(existing.value),
        unit: existing.unit,
        low: String(existing.normalRangeLow),
        high: String(existing.normalRangeHigh),
      };
    } else if (scanned) {
      rows[testType] = {
        included: true,
        value: String(scanned.value),
        unit: scanned.unit || DEFAULT_UNIT[testType],
        low: scanned.normalRangeLow !== undefined ? String(scanned.normalRangeLow) : String(defaultLow),
        high: scanned.normalRangeHigh !== undefined ? String(scanned.normalRangeHigh) : String(defaultHigh),
      };
    } else {
      rows[testType] = {
        included: false,
        value: '',
        unit: DEFAULT_UNIT[testType],
        low: String(defaultLow),
        high: String(defaultHigh),
      };
    }
  }
  return rows;
}

/** Report values entered by hand, grouped by Blood/Liver/Kidney (FR42). This same
 * `useSaveLabReportValues` call is where a future Day-3 OCR "fill this form" feature plugs
 * in — it would build the same LabReportValueInput[] shape a human fills here. */
export function ReportValuesForm({
  report,
  prefill,
  onSaved,
}: {
  report: LabReport;
  prefill?: Partial<Record<ReportValueType, ParsedReportValue>>;
  onSaved?: () => void;
}) {
  const { t } = useLocale();
  const toast = useToast();
  const save = useSaveLabReportValues();
  const [rows, setRows] = useState<Record<ReportValueType, RowState>>(() =>
    initialRows(report, prefill),
  );
  const hasPrefill = prefill ? Object.keys(prefill).length > 0 : false;

  const setRow = (testType: ReportValueType, patch: Partial<RowState>) => {
    setRows((prev) => {
      const current = prev[testType];
      return current ? { ...prev, [testType]: { ...current, ...patch } } : prev;
    });
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const values: LabReportValueInput[] = TYPE_ORDER.flatMap((testType) => {
      const row = rows[testType];
      if (!row || !row.included) return [];
      return [
        {
          testType,
          value: Number(row.value),
          unit: row.unit,
          normalRangeLow: Number(row.low),
          normalRangeHigh: Number(row.high),
        },
      ];
    });
    try {
      await save.mutateAsync({ reportId: report.reportId, values });
      toast({ tone: 'success', message: t('healthRecord.values.saved') });
      onSaved?.();
    } catch {
      toast({ tone: 'error', message: t('healthRecord.values.saveError') });
    }
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-2xl bg-brand-canvas p-4">
      {hasPrefill && (
        <p role="status" className="rounded-xl bg-brand-lime-soft p-3 text-sm font-medium">
          {t('healthRecord.values.checkPrefill')}
        </p>
      )}
      {CATEGORY_ORDER.map((category) => {
        const types = TYPE_ORDER.filter((testType) => REPORT_VALUE_CATEGORY[testType] === category);
        return (
          <div key={category} className="flex flex-col gap-3">
            <h4 className="text-sm font-semibold">{t(`healthRecord.categories.${category}`)}</h4>
            {types.map((testType) => {
              const row = rows[testType];
              if (!row) return null;
              const typeLabel = t(`healthRecord.valueTypes.${testType}`);
              return (
                <div key={testType} className="flex flex-col gap-2 rounded-xl bg-white p-3">
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={row.included}
                      onChange={(e) => setRow(testType, { included: e.target.checked })}
                      className="h-5 w-5 accent-brand-ink"
                    />
                    {typeLabel}
                  </label>
                  {row.included && (
                    <div className={cn('grid grid-cols-2 gap-2 sm:grid-cols-4')}>
                      <Input
                        label={`${typeLabel} ${t('healthRecord.values.valueSuffix')}`}
                        inputMode="decimal"
                        value={row.value}
                        onChange={(e) => setRow(testType, { value: e.target.value })}
                      />
                      <Input
                        label={t('healthRecord.values.unit')}
                        value={row.unit}
                        onChange={(e) => setRow(testType, { unit: e.target.value })}
                      />
                      <Input
                        label={t('healthRecord.values.rangeLow')}
                        inputMode="decimal"
                        value={row.low}
                        onChange={(e) => setRow(testType, { low: e.target.value })}
                      />
                      <Input
                        label={t('healthRecord.values.rangeHigh')}
                        inputMode="decimal"
                        value={row.high}
                        onChange={(e) => setRow(testType, { high: e.target.value })}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      <Button type="submit" leadingIcon={Save} loading={save.isPending} fullWidth>
        {t('healthRecord.values.save')}
      </Button>
    </form>
  );
}
