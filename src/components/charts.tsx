import {
  Bar,
  Cell,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatAxisMoney, formatMoneyCompact, formatPct } from '../lib/format';

/**
 * View model for the chart. Built by the section from the intelligence
 * engine's series (or the clearly-labelled hypothetical series) — the chart
 * itself never computes financial values.
 */
export interface ChartDatum {
  key: string;
  short: string;
  revenue: number | null;
  profit: number | null;
  marginPct: number | null;
  gap: boolean;
  ids: string[];
  revenueAsFiled: string;
  profitAsFiled: string;
  basis?: 'original' | 'revised';
  revised?: boolean;
  flagged?: boolean;
}

const AXIS = { fontSize: 10, fill: '#8f948f' } as const;

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { payload: ChartDatum }[] }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  if (d.gap) {
    return (
      <div className="max-w-56 rounded-lg border border-line-strong bg-raised p-3 text-xs shadow-xl">
        <p className="font-semibold text-ink">FY {d.key}</p>
        <p className="mt-1 leading-relaxed text-ink-soft">
          No accounts filing — shown as a gap, never zero.
        </p>
      </div>
    );
  }
  return (
    <div className="max-w-64 rounded-lg border border-line-strong bg-raised p-3 text-xs shadow-xl">
      <p className="flex items-center justify-between gap-3 font-semibold text-ink">
        FY {d.key}
        {d.basis === 'revised' ? (
          <span className="rounded-full bg-forest-100 px-1.5 py-0.5 text-[10px] font-medium text-forest-800">revised</span>
        ) : null}
      </p>
      <dl className="mt-2 space-y-1.5">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-ink-faint">Revenue</dt>
          <dd className="text-right font-medium tabular-nums text-ink">
            {formatMoneyCompact(d.revenue === null ? null : { asFiled: 0, unit: 'rupees', inr: d.revenue })}
            <span className="block text-[10px] font-normal text-ink-faint">{d.revenueAsFiled} as filed</span>
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-ink-faint">Profit</dt>
          <dd className="text-right font-medium tabular-nums text-ink">
            {formatMoneyCompact(d.profit === null ? null : { asFiled: 0, unit: 'rupees', inr: d.profit })}
            <span className="block text-[10px] font-normal text-ink-faint">{d.profitAsFiled} as filed</span>
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-ink-faint">Margin</dt>
          <dd className="font-medium tabular-nums text-ink">{formatPct(d.marginPct === null ? null : d.marginPct / 100)}</dd>
        </div>
      </dl>
      <p className="mt-2 font-mono text-[10px] text-ink-faint">Sources: {d.ids.join(' · ')}</p>
      {d.flagged ? (
        <p className="mt-1.5 rounded bg-warn-50 px-2 py-1 text-[10px] font-medium text-warn-800">
          Flagged — see Data Quality
        </p>
      ) : null}
    </div>
  );
}

export function FinancialChart({ data, highlightFy }: { data: ChartDatum[]; highlightFy?: string | null }) {
  // The XAxis categories are the SHORT labels (e.g. "20-21") — annotations must
  // use that key or Recharts silently discards them.
  const gapKey = data.find((d) => d.gap)?.short;
  const flagged = data.find((d) => d.flagged);
  const revised = data.find((d) => d.revised && !d.gap && d.revenue !== null);
  const highlightShort = highlightFy ? data.find((d) => d.key === highlightFy)?.short : undefined;
  return (
    <div className="h-[300px] w-full sm:h-[360px]" role="img" aria-label="Revenue, profit and margin by financial year">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 26, right: 6, bottom: 4, left: -6 }} barGap={2}>
          <XAxis dataKey="short" tick={AXIS} interval={0} tickMargin={8} axisLine={{ stroke: '#e7e2d7' }} tickLine={false} />
          <YAxis
            yAxisId="amt"
            tick={AXIS}
            tickFormatter={(v: number) => formatAxisMoney(v)}
            width={62}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            yAxisId="pct"
            orientation="right"
            tick={AXIS}
            tickFormatter={(v: number) => `${v}%`}
            width={40}
            domain={[-25, 15]}
            axisLine={false}
            tickLine={false}
          />
          <RTooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(39, 96, 71, 0.06)' }} />
          {/* Cross-section highlight (from a data-quality finding link) */}
          {highlightShort ? (
            <ReferenceArea
              yAxisId="amt"
              x1={highlightShort}
              x2={highlightShort}
              fill="rgba(180, 83, 9, 0.10)"
              stroke="#b45309"
              strokeDasharray="4 4"
              ifOverflow="visible"
            />
          ) : null}
          {/* Missing financial year */}
          {gapKey ? (
            <ReferenceLine
              yAxisId="amt"
              x={gapKey}
              stroke="#b45309"
              strokeDasharray="3 3"
              label={{ value: 'no accounts filed', position: 'top', fontSize: 10, fill: '#9a5b0c' }}
            />
          ) : null}
          {/* Unusual movement — shown as-filed, flagged, never corrected */}
          {flagged ? (
            <ReferenceLine
              yAxisId="amt"
              x={flagged.short}
              stroke="#b45309"
              strokeDasharray="2 2"
              label={{ value: 'reported as filed · flagged', position: 'top', fontSize: 10, fill: '#9a5b0c' }}
            />
          ) : null}
          {/* Revised accounts supersede the original filing */}
          {revised ? (
            <ReferenceDot
              yAxisId="amt"
              x={revised.short}
              y={revised.revenue!}
              r={4}
              fill="#1d4d38"
              stroke="#ffffff"
              strokeWidth={1.5}
              label={{ value: 'revised', position: 'top', fontSize: 10, fill: '#1d4d38' }}
            />
          ) : null}
          <ReferenceLine yAxisId="pct" y={0} stroke="#e7e2d7" />
          <Bar yAxisId="amt" dataKey="revenue" name="Revenue" radius={[3, 3, 0, 0]} maxBarSize={30}>
            {data.map((d) => (
              <Cell key={d.key} fill={d.gap ? 'transparent' : '#276047'} />
            ))}
          </Bar>
          <Bar yAxisId="amt" dataKey="profit" name="Profit" radius={[3, 3, 0, 0]} maxBarSize={30}>
            {data.map((d) => (
              <Cell key={d.key} fill={d.gap ? 'transparent' : (d.profit ?? 0) < 0 ? '#bf3d2c' : '#a9c4b2'} />
            ))}
          </Bar>
          <Line
            yAxisId="pct"
            type="monotone"
            dataKey="marginPct"
            name="Margin %"
            stroke="#27292c"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            dot={{ r: 2.5, fill: '#27292c', strokeWidth: 0 }}
            activeDot={{ r: 4 }}
            connectNulls={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ChartLegend() {
  const items = [
    { color: '#276047', label: 'Revenue' },
    { color: '#a9c4b2', label: 'Profit' },
    { color: '#bf3d2c', label: 'Loss' },
    { color: '#27292c', label: 'Margin % (right axis)', dashed: true },
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-soft" aria-hidden>
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span
            className="inline-block h-2.5 w-2.5 rounded-[3px]"
            style={i.dashed ? { background: 'repeating-linear-gradient(90deg,#27292c 0 3px,transparent 3px 6px)' } : { background: i.color }}
          />
          {i.label}
        </li>
      ))}
    </ul>
  );
}
