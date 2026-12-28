import { useEffect, useState } from 'react';
import { TrendingDown, TrendingUp } from 'lucide-react';
import type { CompanyIntel } from '../lib/intel';
import type { FinancialYearPoint } from '../lib/intel/metrics';
import { issuesById } from '../lib/intel';
import { onFocusDetail } from '../lib/uiBus';
import {
  formatMoneyCompact,
  formatMoneyFull,
  formatPct,
  shortFy,
} from '../lib/format';
import { Badge, Callout, Card, FilingId, SectionHeader, StatCard, Switch } from '../components/primitives';
import { ChartLegend, FinancialChart } from '../components/charts';
import type { ChartDatum } from '../components/charts';

function toChartData(points: FinancialYearPoint[]): ChartDatum[] {
  return points.map((p) => ({
    key: p.fy.label,
    short: shortFy(p.fy.label),
    revenue: p.revenue?.inr ?? null,
    profit: p.profit?.inr ?? null,
    marginPct: p.margin === null ? null : p.margin * 100,
    gap: p.gap,
    ids: p.sourceIds,
    revenueAsFiled: p.revenue ? `${p.revenue.asFiled.toLocaleString('en-IN')} ${p.revenue.unit}` : '—',
    profitAsFiled: p.profit ? `${p.profit.asFiled.toLocaleString('en-IN')} ${p.profit.unit}` : '—',
    basis: p.basis,
    revised: p.basis === 'revised',
    flagged: p.flags.includes('Q6'),
  }));
}

export function FinancialsSection({ intel }: { intel: CompanyIntel }) {
  const [hypothetical, setHypothetical] = useState(false);
  const [highlightFy, setHighlightFy] = useState<string | null>(null);
  const lookup = issuesById(intel);
  const { metrics } = intel;
  const activePoints = hypothetical && metrics.hypothetical ? metrics.hypothetical.series : metrics.series;

  // Cross-section navigation: a data-quality finding can focus its FY here.
  useEffect(() => onFocusDetail('fy', (fy) => setHighlightFy(fy)), []);
  useEffect(() => {
    if (!highlightFy) return;
    const t = window.setTimeout(() => setHighlightFy(null), 6000);
    return () => window.clearTimeout(t);
  }, [highlightFy]);

  const bestGrowth = metrics.series.reduce<FinancialYearPoint | null>(
    (best, p) => (!p.gap && p.revenueGrowth !== null && (best === null || p.revenueGrowth > best.revenueGrowth!) ? p : best),
    null,
  );

  return (
    <section id="financials" aria-labelledby="financials-title" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6">
      <SectionHeader
        index="03"
        title="Financial intelligence"
        description="Revenue, profit and margins by financial year — normalized to rupees from three different filed units, with every source filing referenced. FY 2023-24 is shown exactly as filed."
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
        <StatCard
          label="Loss years"
          value={`${metrics.lossYears.length} of ${metrics.series.filter((p) => !p.gap).length}`}
          sub={metrics.lossYears.map((fy) => `FY ${fy}`).join(', ')}
          tooltip="Years whose filed profit is negative. Missing years are not counted in either direction."
        />
        <StatCard
          label="Profitable years"
          value={`${metrics.profitableYears.length} of ${metrics.series.filter((p) => !p.gap).length}`}
          sub={`Latest margin ${formatPct(metrics.latest?.margin ?? null)}`}
        />
        <StatCard
          label="Sharpest revenue move"
          value={bestGrowth ? formatPct(bestGrowth.revenueGrowth, { signed: true }) : '—'}
          sub={bestGrowth ? `FY ${bestGrowth.fy.label}` : undefined}
          tone={bestGrowth && Math.abs(bestGrowth.revenueGrowth!) >= 0.6 ? 'flagged' : 'default'}
          tooltip="Largest year-over-year revenue change in the series. Extreme values are flagged for review in Data Quality rather than explained away."
        />
        <StatCard
          label="Revenue CAGR"
          value={metrics.cagr ? formatPct(metrics.cagr.value) : '—'}
          sub={metrics.cagr ? `${metrics.cagr.years} FY intervals` : undefined}
          tooltip={
            intel.overview.cagrCaveat
              ? 'Distorted by the flagged FY 2023-24 figure — read the finding in Data Quality before quoting this number.'
              : undefined
          }
        />
      </div>

      {/* Chart card */}
      <Card className="mt-8 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">Revenue, profit &amp; margin by financial year</h3>
            <p className="mt-1 text-xs text-ink-faint">Bars: ₹ normalized from filed units · dashed line: margin (right axis)</p>
          </div>
          {metrics.hypothetical ? (
            <Switch
              checked={hypothetical}
              onChange={setHypothetical}
              label="Hypothetical: S1239 as crores"
            />
          ) : null}
        </div>

        {hypothetical ? (
          <Callout tone="amber" title="Hypothetical scenario — not filed data" icon={<TrendingDown size={14} aria-hidden />}>
            <p className="text-xs leading-relaxed">{metrics.hypothetical!.note}</p>
          </Callout>
        ) : null}

        <div className="mt-4">
          <FinancialChart data={toChartData(activePoints)} highlightFy={highlightFy} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <ChartLegend />
            <p className="text-[11px] text-ink-faint">Hover or tap a year for as-filed values and sources</p>
          </div>
          {highlightFy ? (
            <p className="mt-2 rounded-lg border border-warn-100 bg-warn-50 px-3 py-2 text-xs font-medium text-warn-800">
              Highlighted from the data-quality register: FY {highlightFy}. Open its card below for the full finding.
            </p>
          ) : null}
        </div>
      </Card>

      {/* Year-by-year */}
      <h3 className="mt-12 text-sm font-semibold uppercase tracking-wider text-ink-faint">Year by year — what changed</h3>
      <div className="mt-4 space-y-3">
        {metrics.series.map((p) => {
          const isGap = p.gap;
          return (
            <Card
              key={p.fy.label}
              className={`p-4 sm:p-5 ${isGap ? 'border-dashed border-warn-100 bg-warn-50/40' : ''} ${
                highlightFy === p.fy.label ? 'ring-2 ring-warn-600 ring-offset-2 ring-offset-paper' : ''
              }`}
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="font-display text-base font-semibold text-ink sm:text-lg">FY {p.fy.label}</span>
                {p.basis === 'revised' ? <Badge tone="forest">revised figures</Badge> : null}
                {isGap ? <Badge tone="amber">no accounts filed</Badge> : null}
                {p.flags.map((fid) => (
                  <a key={fid} href="#quality" title={lookup.get(fid)?.title}>
                    <Badge tone="amber">{fid} · {lookup.get(fid)?.category}</Badge>
                  </a>
                ))}
                <span className="ml-auto flex flex-wrap items-center gap-1.5">
                  {p.sourceIds.map((id) => (
                    <FilingId key={id} id={id} />
                  ))}
                </span>
              </div>
              {isGap ? (
                <p className="mt-2 text-sm text-ink-soft">{p.narrative}</p>
              ) : (
                <>
                  <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-ink-faint">Revenue</p>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{formatMoneyCompact(p.revenue)}</p>
                      <p className="text-[11px] text-ink-faint">
                        {p.revenue?.asFiled.toLocaleString('en-IN')} {p.revenue?.unit} as filed
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-ink-faint">Profit</p>
                      <p
                        className={`mt-0.5 text-sm font-semibold tabular-nums ${
                          (p.profit?.inr ?? 0) < 0 ? 'text-danger-600' : 'text-forest-700'
                        }`}
                      >
                        {formatMoneyCompact(p.profit)}
                      </p>
                      <p className="text-[11px] text-ink-faint">
                        {p.profit?.asFiled.toLocaleString('en-IN')} {p.profit?.unit} as filed
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-ink-faint">
                        Growth{' '}
                        {p.revenueGrowthSpan && p.revenueGrowthSpan > 1 ? `(${p.revenueGrowthSpan}-yr span)` : '(YoY)'}
                      </p>
                      <p
                        className={`mt-0.5 flex items-center gap-1 text-sm font-semibold tabular-nums ${
                          (p.revenueGrowth ?? 0) < 0 ? 'text-danger-600' : 'text-forest-700'
                        }`}
                      >
                        {(p.revenueGrowth ?? 0) < 0 ? (
                          <TrendingDown size={13} aria-hidden />
                        ) : (
                          <TrendingUp size={13} aria-hidden />
                        )}
                        {formatPct(p.revenueGrowth, { signed: true })}
                      </p>
                      <p className="text-[11px] text-ink-faint">exact: {formatMoneyFull(p.revenue)}</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wider text-ink-faint">Margin</p>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">{formatPct(p.margin)}</p>
                      <p className="text-[11px] text-ink-faint">profit ÷ revenue</p>
                    </div>
                  </div>
                  <p className="mt-3 border-t border-line/60 pt-3 text-sm leading-relaxed text-ink-soft">{p.narrative}</p>
                </>
              )}
            </Card>
          );
        })}
      </div>
    </section>
  );
}
