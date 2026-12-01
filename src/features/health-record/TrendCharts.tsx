import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useReportTrends } from '@/api/queries';
import type { RangeStatus, TrendGroup, TrendSeries } from '@/api/types';
import { QueryState } from '@/components/QueryState';
import { Badge, SkeletonCard } from '@/components/ui';
import { brandColors } from '@/lib/tokens';
import { useLocale } from '@/lib/useLocale';

const STATUS_TONE: Record<RangeStatus, 'risk-low' | 'risk-high'> = {
  within: 'risk-low',
  above: 'risk-high',
  below: 'risk-high',
};

const tooltipStyle = { borderRadius: 12, border: 'none', color: brandColors.ink };

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: { status: RangeStatus };
}

function StatusDot({ cx, cy, payload }: DotProps) {
  if (cx === undefined || cy === undefined || !payload) return null;
  const fill = payload.status === 'within' ? brandColors['risk-low'] : brandColors['risk-high'];
  return <circle cx={cx} cy={cy} r={5} fill={fill} stroke={brandColors.ink} strokeWidth={1.5} />;
}

/** Per-test trend charts grouped by Blood/Liver/Kidney (FR44): within/above/below is always
 * shown as text + colour (never colour alone), matching RiskBadge's convention. */
export function TrendCharts() {
  const query = useReportTrends();
  return (
    <QueryState
      query={query}
      skeleton={<SkeletonCard />}
      isEmpty={(groups) => groups.length === 0}
      empty={null}
    >
      {(groups) => (
        <div className="flex flex-col gap-4">
          {groups.map((group) => (
            <TrendCategorySection key={group.category} group={group} />
          ))}
        </div>
      )}
    </QueryState>
  );
}

function TrendCategorySection({ group }: { group: TrendGroup }) {
  const { t } = useLocale();
  return (
    <section aria-labelledby={`trends-${group.category}`} className="rounded-3xl bg-white p-5">
      <h2 id={`trends-${group.category}`} className="mb-3 text-lg font-semibold">
        {t(`healthRecord.categories.${group.category}`)}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {group.series.map((series) => (
          <TrendChart key={series.testType} series={series} />
        ))}
      </div>
    </section>
  );
}

function TrendChart({ series }: { series: TrendSeries }) {
  const { t, n, d } = useLocale();
  const data = series.points.map((point) => ({
    label: d(point.testDate, { day: 'numeric', month: 'short' }),
    value: point.value,
    status: point.status,
  }));
  const latest = series.points[series.points.length - 1];
  if (!latest) return null;
  const delta = latest.changeFromPrevious;
  const deltaText = delta === null ? null : delta > 0 ? `+${n(delta)}` : n(delta);
  const summary = data.map((p) => `${p.label}: ${n(p.value)}`).join(', ');
  const typeLabel = t(`healthRecord.valueTypes.${series.testType}`);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{typeLabel}</h3>
        {deltaText !== null && (
          <span className="rounded-full bg-brand-lime-soft px-2 py-0.5 text-xs font-medium text-brand-ink">
            {deltaText}
          </span>
        )}
      </div>
      <div className="h-32" role="img" aria-label={`${typeLabel} — ${summary}`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
            <CartesianGrid stroke={brandColors.line} vertical={false} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fill: brandColors.muted, fontSize: 11 }}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={36}
              tick={{ fill: brandColors.muted, fontSize: 11 }}
            />
            <ReferenceArea
              y1={series.normalRangeLow}
              y2={series.normalRangeHigh}
              fill={brandColors.lavender}
              fillOpacity={0.15}
            />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value) => [`${n(Number(value))} ${series.unit}`, '']}
            />
            <Line
              type="monotone"
              dataKey="value"
              stroke={brandColors.ink}
              strokeWidth={2}
              dot={<StatusDot />}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Badge tone={STATUS_TONE[latest.status]} size="sm">
        {t(`healthRecord.trends.status.${latest.status}`)}
      </Badge>
    </div>
  );
}
