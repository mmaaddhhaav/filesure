import type { ProcessResult, NormalizedFiling, NormalizedFilingData } from '../types';
import { parseFyLabel } from '../pipeline/dates';
import type { FilingDate, FiscalYear } from '../pipeline/dates';
import { toMoney } from '../pipeline/units';
import type { Money } from '../pipeline/units';
import { formatMoneyCompact, formatMoneyCompactAbs, formatPct } from '../format';

/**
 * Financial intelligence (Stage 3, Part A.1).
 *
 * Rules enforced here:
 * - Missing financial years are structural gaps: revenue/profit/growth/margin
 *   are null and the point is marked `gap` — never zero, never interpolated.
 * - Revised accounts (Q4) are the authoritative figures for their FY; the
 *   original stays referenced in `sourceIds` and `basis` records which was used.
 * - Profit growth is computed only when both years were profitable — a sign
 *   flip makes percentages misleading, so those years get prose instead.
 * - Growth across a missing FY carries `revenueGrowthSpan` so the UI can label
 *   the measurement interval honestly.
 */

export interface FinancialYearPoint {
  fy: FiscalYear;
  gap: boolean;
  revenue: Money | null;
  profit: Money | null;
  /** Fraction vs the previous available FY (e.g. 4.2391 = +423.91%). */
  revenueGrowth: number | null;
  /** FY intervals the growth spans (2 when measured across a missing FY). */
  revenueGrowthSpan: number | null;
  /** Only when both the previous and this year were profitable. */
  profitGrowth: number | null;
  /** profit / revenue; unit-independent. Null when revenue is absent or zero. */
  margin: number | null;
  /** Filing IDs behind this point, source order (original → revised). */
  sourceIds: string[];
  basis: 'original' | 'revised';
  /** QualityIssue ids stitched by buildIntel (e.g. "Q6" on FY 2023-24). */
  flags: string[];
  narrative: string;
}

export interface CapitalEvent {
  filingId: string;
  date: FilingDate;
  kind: 'incorporation' | 'allotment';
  amount: Money;
  shares: number | null;
  impliedPricePerShare: Money | null;
}

export interface HypotheticalScenario {
  note: string;
  basisFilingId: string;
  series: FinancialYearPoint[];
}

export interface IntelMetrics {
  series: FinancialYearPoint[];
  gaps: string[];
  latest: FinancialYearPoint | null;
  cagr: { value: number; fromFyLabel: string; toFyLabel: string; years: number } | null;
  profitableYears: string[];
  lossYears: string[];
  capitalEvents: CapitalEvent[];
  knownCapitalTotal: Money;
  shareholdersLatest: { count: number; fy: FiscalYear | null; filingId: string } | null;
  hypothetical: HypotheticalScenario | null;
}

type AccountsData = Extract<NormalizedFilingData, { kind: 'accounts' }>;

function asAccounts(f: NormalizedFiling): AccountsData {
  if (f.data.kind !== 'accounts') throw new Error(`${f.id} is not an accounts filing`);
  return f.data;
}

function describeYear(
  point: Pick<FinancialYearPoint, 'fy' | 'revenue' | 'profit' | 'revenueGrowth' | 'revenueGrowthSpan' | 'profitGrowth'>,
  prev: FinancialYearPoint | null,
  isFirstProfit: boolean,
  isLatest: boolean,
): string {
  const parts: string[] = [];
  const revenue = point.revenue!;
  const profit = point.profit!;

  if (point.revenueGrowth === null) {
    parts.push(`Revenue was ${formatMoneyCompact(revenue)} (as filed).`);
  } else {
    const verb = point.revenueGrowth >= 0 ? 'grew' : 'fell';
    const span =
      point.revenueGrowthSpan === 1
        ? ''
        : ` over ${point.revenueGrowthSpan} years (measured against FY ${prev!.fy.label}, since the intervening year has no accounts)`;
    parts.push(`Revenue ${verb} ${formatPct(Math.abs(point.revenueGrowth))}${span} to ${formatMoneyCompact(revenue)}.`);
  }

  const prevProfit = prev?.profit ?? null;
  if (!prevProfit) {
    parts.push(
      profit.inr >= 0
        ? `The company recorded a profit of ${formatMoneyCompactAbs(profit)}.`
        : `The company recorded a loss of ${formatMoneyCompactAbs(profit)}.`,
    );
  } else if (prevProfit.inr < 0 && profit.inr >= 0) {
    parts.push(`The company returned to profit at ${formatMoneyCompactAbs(profit)} (from a ${formatMoneyCompactAbs(prevProfit)} loss).`);
  } else if (prevProfit.inr >= 0 && profit.inr < 0) {
    parts.push(`The company fell back to a loss of ${formatMoneyCompactAbs(profit)} (from a ${formatMoneyCompactAbs(prevProfit)} profit).`);
  } else if (point.profitGrowth !== null) {
    parts.push(`Profit ${point.profitGrowth >= 0 ? 'rose' : 'fell'} ${formatPct(Math.abs(point.profitGrowth))} to ${formatMoneyCompactAbs(profit)}.`);
  } else {
    parts.push(`Profit was ${formatMoneyCompactAbs(profit)}.`);
  }

  if (isFirstProfit) parts.push('This was its first profitable year.');
  if (revenue.inr >= 10_000_000 && (prev?.revenue?.inr ?? 0) < 10_000_000) {
    parts.push('Revenue crossed ₹1 crore for the first time.');
  }
  if (point.revenueGrowth !== null && point.revenueGrowth <= -0.9) {
    parts.push('This figure is reported exactly as filed; see the data-quality finding for this year before relying on it.');
  }
  if (point.revenueGrowth !== null && point.revenueGrowth >= 10) {
    parts.push('The rebound is measured against the flagged previous-year figure (see Data Quality).');
  }
  if (isLatest) parts.push('This is the latest reported year.');
  return parts.join(' ');
}

function clonePoint(p: FinancialYearPoint): FinancialYearPoint {
  return { ...p, sourceIds: [...p.sourceIds], flags: [...p.flags] };
}

function buildSeries(process: ProcessResult): FinancialYearPoint[] {
  const accounts = process.filings.filter((f) => f.data.kind === 'accounts' && f.financialYear !== null);
  const byFy = new Map<string, NormalizedFiling[]>();
  for (const f of accounts) {
    const key = f.financialYear!.label;
    const list = byFy.get(key) ?? [];
    list.push(f);
    byFy.set(key, list);
  }
  if (byFy.size === 0) return [];

  const startYears = [...byFy.keys()].map((l) => parseFyLabel(l)!.startYear).sort((a, b) => a - b);
  const series: FinancialYearPoint[] = [];
  let prev: FinancialYearPoint | null = null;
  let firstProfitSeen = false;

  for (let y = startYears[0]; y <= startYears[startYears.length - 1]; y++) {
    const fy = parseFyLabel(`${y}-${String((y + 1) % 100).padStart(2, '0')}`)!;
    const chain = byFy.get(fy.label);
    if (!chain) {
      series.push({
        fy,
        gap: true,
        revenue: null,
        profit: null,
        revenueGrowth: null,
        revenueGrowthSpan: null,
        profitGrowth: null,
        margin: null,
        sourceIds: [],
        basis: 'original',
        flags: [],
        narrative: `No accounts filing is available for FY ${fy.label}; FileSure shows this as a gap rather than zero.`,
      });
      continue;
    }
    const ordered = [...chain].sort((a, b) => a.recordIndex - b.recordIndex);
    const authoritative = ordered.find((f) => f.supersededBy === null) ?? ordered[ordered.length - 1];
    const data = asAccounts(authoritative);
    const isLatest = y === startYears[startYears.length - 1];
    const point: FinancialYearPoint = {
      fy,
      gap: false,
      revenue: data.revenue,
      profit: data.profit,
      revenueGrowth: null,
      revenueGrowthSpan: null,
      profitGrowth: null,
      margin: null,
      sourceIds: ordered.map((f) => f.id),
      basis: authoritative.supersedes !== null ? 'revised' : 'original',
      flags: [],
      narrative: '',
    };
    if (prev && prev.revenue && prev.revenue.inr > 0) {
      point.revenueGrowth = (data.revenue.inr - prev.revenue.inr) / prev.revenue.inr;
      point.revenueGrowthSpan = fy.startYear - prev.fy.startYear;
    }
    if (prev && prev.profit && prev.profit.inr > 0 && data.profit.inr > 0) {
      point.profitGrowth = (data.profit.inr - prev.profit.inr) / prev.profit.inr;
    }
    if (data.revenue.inr !== 0) point.margin = data.profit.inr / data.revenue.inr;

    const isFirstProfit = prev !== null && prev.profit!.inr < 0 && data.profit.inr >= 0 && !firstProfitSeen;
    point.narrative = describeYear(point, prev, isFirstProfit, isLatest);
    if (isFirstProfit) firstProfitSeen = true;

    series.push(point);
    prev = point;
  }
  return series;
}

function buildHypothetical(series: FinancialYearPoint[]): HypotheticalScenario | null {
  const idx = series.findIndex(
    (p) => !p.gap && p.revenueGrowth !== null && p.revenueGrowth <= -0.9 && p.revenue?.unit === 'lakhs',
  );
  if (idx === -1) return null;
  const hyp = series.map(clonePoint);
  const drop = hyp[idx];
  const real = series[idx];

  // Scenario: the filed number stays 8.91 but the declared unit is read as crores.
  drop.revenue = toMoney(real.revenue!.asFiled, 'crores');
  drop.profit = toMoney(real.profit!.asFiled, 'crores');
  const prev = idx > 0 ? series[idx - 1] : null;
  if (prev?.revenue && prev.revenue.inr > 0) drop.revenueGrowth = (drop.revenue.inr - prev.revenue.inr) / prev.revenue.inr;
  if (prev?.profit && prev.profit.inr > 0 && drop.profit.inr > 0) {
    drop.profitGrowth = (drop.profit.inr - prev.profit.inr) / prev.profit.inr;
  }
  drop.margin = drop.revenue.inr !== 0 ? drop.profit.inr / drop.revenue.inr : null;
  drop.narrative = describeYear(drop, prev ?? null, false, idx === series.length - 1);

  const nextIdx = idx + 1;
  if (nextIdx < hyp.length && !hyp[nextIdx].gap && hyp[nextIdx].revenue) {
    const next = hyp[nextIdx];
    next.revenueGrowth = (next.revenue!.inr - drop.revenue.inr) / drop.revenue.inr;
    next.revenueGrowthSpan = 1;
    if (drop.profit.inr > 0 && next.profit && next.profit.inr > 0) {
      next.profitGrowth = (next.profit.inr - drop.profit.inr) / drop.profit.inr;
    }
    next.margin = next.revenue!.inr !== 0 ? next.profit!.inr / next.revenue!.inr : null;
    next.narrative = describeYear(next, drop, false, nextIdx === hyp.length - 1);
  }

  return {
    note:
      'Hypothetical comparison only. It treats the FY 2023-24 filing (S1239) as if its declared unit were crores — the filed data says ₹8.91 lakh and FileSure reports that everywhere else. No correction has been applied.',
    basisFilingId: real.sourceIds[real.sourceIds.length - 1] ?? 'S1239',
    series: hyp,
  };
}

export function buildMetrics(process: ProcessResult): IntelMetrics {
  const series = buildSeries(process);
  const nonGap = series.filter((p) => !p.gap);

  const capitalEvents: CapitalEvent[] = process.filings
    .filter((f) => f.data.kind === 'incorporation' || f.data.kind === 'shareAllotment')
    .map((f) => {
      if (f.data.kind === 'incorporation') {
        return { filingId: f.id, date: f.filed, kind: 'incorporation' as const, amount: f.data.capital, shares: null, impliedPricePerShare: null };
      }
      if (f.data.kind === 'shareAllotment') {
        return {
          filingId: f.id,
          date: f.filed,
          kind: 'allotment' as const,
          amount: f.data.raised,
          shares: f.data.shares,
          impliedPricePerShare: f.data.impliedPricePerShare,
        };
      }
      throw new Error('Unreachable: filtered to incorporation/allotment');
    });
  const knownCapitalTotal = toMoney(capitalEvents.reduce((s, e) => s + e.amount.inr, 0), 'rupees');

  const latestReturn = [...process.filings]
    .filter((f) => f.data.kind === 'annualReturn')
    .sort((a, b) => a.filed.date.getTime() - b.filed.date.getTime())
    .at(-1);
  const shareholdersLatest =
    latestReturn && latestReturn.data.kind === 'annualReturn'
      ? { count: latestReturn.data.shareholders, fy: latestReturn.financialYear, filingId: latestReturn.id }
      : null;

  const first = nonGap.find((p) => (p.revenue?.inr ?? 0) > 0);
  const last = [...nonGap].reverse().find((p) => (p.revenue?.inr ?? 0) > 0);
  const cagr =
    first && last && first.fy.startYear < last.fy.startYear
      ? {
          value: Math.pow(last.revenue!.inr / first.revenue!.inr, 1 / (last.fy.startYear - first.fy.startYear)) - 1,
          fromFyLabel: first.fy.label,
          toFyLabel: last.fy.label,
          years: last.fy.startYear - first.fy.startYear,
        }
      : null;

  return {
    series,
    gaps: series.filter((p) => p.gap).map((p) => p.fy.label),
    latest: nonGap.at(-1) ?? null,
    cagr,
    profitableYears: nonGap.filter((p) => (p.profit?.inr ?? 0) > 0).map((p) => p.fy.label),
    lossYears: nonGap.filter((p) => (p.profit?.inr ?? 0) < 0).map((p) => p.fy.label),
    capitalEvents,
    knownCapitalTotal,
    shareholdersLatest,
    hypothetical: buildHypothetical(series),
  };
}
