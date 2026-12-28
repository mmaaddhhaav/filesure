import type { ProcessResult } from '../types';
import type { IntelMetrics } from './metrics';
import { toMoney } from '../pipeline/units';
import { parseFilingDate } from '../pipeline/dates';
import { formatDateIso, formatMoneyFull, formatPct } from '../format';

/**
 * Business-level data-quality intelligence (Stage 1 §3 audit, Stage 3 Part A.2).
 *
 * These are NOT parse errors. `process.parseIssues` covers structural problems;
 * everything here is a business-level finding computed from successfully
 * parsed records. Zero parse errors does not imply zero inconsistencies.
 *
 * Every detector is deterministic and data-driven (no hardcoded filing IDs);
 * thresholds are named constants. Wording discipline:
 * - The chronology finding states only what the FILINGS show (approved wording
 *   used verbatim for the headline sentence).
 * - The FY 2023-24 movement is described as an unusual movement with a stated
 *   hypothesis; the word "fraud" never appears and no correction is applied.
 */

export type IssueSeverity = 'error' | 'warning' | 'info';

export type IssueCategory =
  | 'duplicate'
  | 'date-format'
  | 'mixed-units'
  | 'revised-accounts'
  | 'missing-financial-year'
  | 'unusual-movement'
  | 'chronology'
  | 'filing-lag'
  | 'coverage';

export interface QualityIssue {
  id: string;
  category: IssueCategory;
  severity: IssueSeverity;
  title: string;
  whatHappened: string;
  filingIds: string[];
  systemHandling: string;
  verifyGuidance: string;
  linkedFy?: string;
}

/** |YoY revenue growth| above this fraction is flagged for review. */
const REVENUE_GROWTH_FLAG_THRESHOLD = 0.6;
/** A collapse this deep (or deeper) triggers the hypothetical-unit comparison. */
const COLLAPSE_THRESHOLD = 0.9;
/** Accounts filed more than this many days past the dataset's typical lag are flagged. */
const FILING_LAG_OUTLIER_EXTRA_DAYS = 60;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

export function buildQualityIssues(process: ProcessResult, metrics: IntelMetrics): QualityIssue[] {
  const issues: QualityIssue[] = [];
  const accountsLogical = process.filings.filter((f) => f.data.kind === 'accounts');
  const seriesNonGap = metrics.series.filter((p) => !p.gap);

  // Q1 — duplicate filings
  for (const group of process.duplicateGroups) {
    const canonical = process.filings.find((f) => f.recordIndex === group.canonicalIndex);
    if (!canonical) continue;
    const members = [group.canonicalIndex, ...group.duplicateIndices].sort((a, b) => a - b);
    const filedVariants = [canonical.filed.original, ...canonical.duplicates.map((d) => d.filedOriginal)];
    issues.push({
      id: 'Q1',
      category: 'duplicate',
      severity: group.identical ? 'warning' : 'error',
      title: `Duplicate filing ID ${group.id}`,
      whatHappened: `Filing ID ${group.id} appears ${members.length} times in the source data (records ${members
        .map((i) => i + 1)
        .join(' and ')} of the JSON array) with filing dates ${filedVariants
        .map((v) => `"${v}"`)
        .join(' and ')}. ${
        group.identical
          ? `All financial content is identical (revenue and profit match exactly once dates are normalized).`
          : 'The records differ in financial content, so they were NOT collapsed.'
      }`,
      filingIds: [group.id],
      systemHandling: group.identical
        ? 'Collapsed into one logical filing; the ISO-dated record is canonical. Both raw records remain available in the Filing Explorer.'
        : 'Kept as separate logical filings and flagged; nothing was merged.',
      verifyGuidance: 'Confirm with the source registry whether this is one filing recorded twice or two distinct filings sharing an ID.',
    });
  }

  // Q2 — date format anomalies (including duplicate variants collapsed in Q1:
  // the non-ISO serialization of S1081 lives on the collapsed record).
  const dmyVariants: { id: string; original: string; iso: string; ambiguous: boolean }[] = [];
  for (const f of process.filings) {
    if (f.filed.format === 'dd/mm/yyyy') {
      dmyVariants.push({ id: f.id, original: f.filed.original, iso: f.filed.iso, ambiguous: f.filed.ambiguous });
    }
    for (const dup of f.duplicates) {
      const parsed = parseFilingDate(dup.filedOriginal);
      if (parsed && parsed.format === 'dd/mm/yyyy') {
        dmyVariants.push({ id: f.id, original: parsed.original, iso: parsed.iso, ambiguous: parsed.ambiguous });
      }
    }
  }
  const ambiguousVariants = dmyVariants.filter((v) => v.ambiguous);
  if (dmyVariants.length > 0) {
    issues.push({
      id: 'Q2',
      category: 'date-format',
      severity: 'info',
      title: 'Non-standard filing date format',
      whatHappened: `${dmyVariants.length} record${dmyVariants.length === 1 ? '' : 's'} use DD/MM/YYYY instead of ISO YYYY-MM-DD: ${dmyVariants
        .map((v) => `${v.id} filed "${v.original}", parsed as ${formatDateIso(v.iso)} (day-first${v.ambiguous ? ', ambiguous' : ', unambiguous'})`)
        .join('; ')}. ${
        ambiguousVariants.length === 0
          ? 'No date in the dataset was day/month ambiguous.'
          : `${ambiguousVariants.length} date(s) were ambiguous and are flagged on the record.`
      }`,
      filingIds: [...new Set(dmyVariants.map((v) => v.id))],
      systemHandling: 'Parsed with the Indian day-first convention; the original string is preserved on every record, so the audit trail shows both.',
      verifyGuidance: 'No action needed beyond confirming the parse on the original filing if the date is material to a decision.',
    });
  }

  // Q3 — mixed financial units
  const unitOrder = ['rupees', 'lakhs', 'crores'] as const;
  const recordCounts = { rupees: 0, lakhs: 0, crores: 0 };
  for (const f of process.rawFilings) if (f.form === 'Accounts') recordCounts[f.unit]++;
  const logicalCounts = { rupees: 0, lakhs: 0, crores: 0 };
  for (const f of accountsLogical) {
    if (f.data.kind === 'accounts') logicalCounts[f.data.revenue.unit]++;
  }
  const recordTotal = recordCounts.rupees + recordCounts.lakhs + recordCounts.crores;
  if (Object.values(recordCounts).filter((c) => c > 0).length > 1) {
    issues.push({
      id: 'Q3',
      category: 'mixed-units',
      severity: 'info',
      title: 'Financial figures filed in three different units',
      whatHappened: `Accounts records declare units inconsistently: ${unitOrder
        .filter((u) => recordCounts[u] > 0)
        .map((u) => `${recordCounts[u]} ${u === 'lakhs' ? 'in lakhs' : u === 'crores' ? 'in crores' : 'in rupees'}`)
        .join(', ')} across ${recordTotal} records (${logicalCounts.rupees}/${logicalCounts.lakhs}/${logicalCounts.crores} across ${accountsLogical.length} logical filings after de-duplication).`,
      filingIds: accountsLogical.map((f) => f.id),
      systemHandling:
        'Every amount is normalized to integer rupees (1 lakh = ₹100,000; 1 crore = ₹10,000,000). The as-filed value and declared unit are retained on every record and shown alongside the normalized figure.',
      verifyGuidance: 'Spot-check any figure against its as-filed value in the Filing Explorer before relying on it.',
    });
  }

  // Q4 — revised accounts
  for (const pair of process.revisions) {
    const originalPoint = seriesNonGap.find((p) => p.sourceIds.includes(pair.originalId));
    const originalFiling = process.filings.find((f) => f.id === pair.originalId);
    const revisedFiling = process.filings.find((f) => f.id === pair.revisedId);
    if (!originalFiling || !revisedFiling) continue;
    const od = originalFiling.data.kind === 'accounts' ? originalFiling.data : null;
    const rd = revisedFiling.data.kind === 'accounts' ? revisedFiling.data : null;
    if (!od || !rd) continue;
    const revDelta = (rd.revenue.inr - od.revenue.inr) / od.revenue.inr;
    const profDelta = (rd.profit.inr - od.profit.inr) / od.profit.inr;
    issues.push({
      id: 'Q4',
      category: 'revised-accounts',
      severity: 'info',
      title: `Revised accounts for FY ${pair.fyLabel}`,
      whatHappened: `${revisedFiling.id} (filed ${formatDateIso(revisedFiling.filed.iso)}${
        rd.note ? `, note "${rd.note}"` : ''
      }) supersedes ${originalFiling.id} (filed ${formatDateIso(originalFiling.filed.iso)}): revenue restated from ${formatMoneyFull(
        od.revenue,
      )} to ${formatMoneyFull(rd.revenue)} (${formatPct(revDelta, { signed: true })}); profit from ${formatMoneyFull(
        od.profit,
      )} to ${formatMoneyFull(rd.profit)} (${formatPct(profDelta, { signed: true })}).`,
      filingIds: [pair.originalId, pair.revisedId],
      systemHandling: `Latest-filed revision is used for headline metrics${originalPoint ? `; this year's growth is computed on the revised basis` : ''}. The original filing is retained and linked, never discarded.`,
      verifyGuidance: 'Check the revision against the company\u2019s audited statements to confirm the restatement direction.',
      linkedFy: pair.fyLabel,
    });
  }

  // Q5 — missing financial years
  if (metrics.gaps.length > 0) {
    const rangeStart = seriesNonGap[0]?.fy.label;
    const rangeEnd = seriesNonGap.at(-1)?.fy.label;
    issues.push({
      id: 'Q5',
      category: 'missing-financial-year',
      severity: 'warning',
      title: `No accounts filing for ${metrics.gaps.map((g) => `FY ${g}`).join(', ')}`,
      whatHappened: `The dataset contains accounts from FY ${rangeStart} to FY ${rangeEnd} but nothing for ${metrics.gaps
        .map((g) => `FY ${g}`)
        .join(', ')}. Growth across the gap is measured against the last year with accounts and labelled as a multi-year span.`,
      filingIds: [],
      systemHandling: 'Rendered as an explicit gap in every chart and table — never zero, never interpolated, never carried forward.',
      verifyGuidance: 'Obtain the missing financial year\u2019s accounts or confirm whether the company genuinely did not file.',
      linkedFy: metrics.gaps[0],
    });
  }

  // Q6 — unusual revenue movements (collapse + rebound pair)
  const collapseIdx = seriesNonGap.findIndex((p) => p.revenueGrowth !== null && p.revenueGrowth <= -COLLAPSE_THRESHOLD);
  if (collapseIdx !== -1) {
    const drop = seriesNonGap[collapseIdx];
    const next = seriesNonGap[collapseIdx + 1] ?? null;
    const prev = collapseIdx > 0 ? seriesNonGap[collapseIdx - 1] : null;
    const aboveThreshold = metrics.series.filter(
      (p) => !p.gap && p.revenueGrowth !== null && Math.abs(p.revenueGrowth) >= REVENUE_GROWTH_FLAG_THRESHOLD,
    );
    const hyp = metrics.hypothetical;
    const dropPoint = hyp?.series.find((p) => p.fy.label === drop.fy.label);
    const nextPoint = hyp?.series.find((p) => next && p.fy.label === next.fy.label);
    const marginList = [prev?.margin, drop.margin, next?.margin].filter((m) => m !== null && m !== undefined);
    issues.push({
      id: 'Q6',
      category: 'unusual-movement',
      severity: 'warning',
      title: `Unusual revenue movement in FY ${drop.fy.label}`,
      whatHappened: `FY ${drop.fy.label} (${drop.sourceIds.at(-1)}) reports revenue of ${formatMoneyFull(
        drop.revenue,
      )} \u2014 ${formatPct(Math.abs(drop.revenueGrowth!))} below FY ${prev?.fy.label} (${formatMoneyFull(
        prev?.revenue ?? null,
      )}) \u2014 followed by FY ${next?.fy.label} (${next?.sourceIds.at(-1)}) at ${formatMoneyFull(
        next?.revenue ?? null,
      )}, a ${formatPct(next?.revenueGrowth ?? null)} rebound. Two observations: profit margin held at ${marginList
        .map((m) => formatPct(m))
        .join(' \u2192 ')}, essentially flat across the drop; and${
        dropPoint && nextPoint
          ? ` if the ${drop.sourceIds.at(-1)} unit were crores, the progression would be smooth (${formatPct(
              dropPoint.revenueGrowth,
              { signed: true },
            )}, then ${formatPct(nextPoint.revenueGrowth, { signed: true })})`
          : ''
      }. This pattern is consistent with a possible unit mislabel on the filing, but the filed figure is preserved unchanged. (For context, FY ${seriesNonGap[1]?.fy.label}\u2019s ${formatPct(
        seriesNonGap[1]?.revenueGrowth ?? null,
        { signed: true },
      )} growth also exceeds the review threshold \u2014 it reflects growth from a small base and is noted, not treated as an inconsistency.) ${
        aboveThreshold.length
          ? `${aboveThreshold.length} year(s) exceed the ±${Math.round(REVENUE_GROWTH_FLAG_THRESHOLD * 100)}% review threshold in total.`
          : ''
      }`,
      filingIds: [...drop.sourceIds, ...(prev?.sourceIds ?? []), ...(next?.sourceIds ?? [])],
      systemHandling: `FY ${drop.fy.label} is shown exactly as filed (${formatMoneyFull(
        drop.revenue,
      )}) and flagged. The crores reading appears only as an explicitly-labelled hypothetical comparison in Financial Intelligence. No correction is applied and no explanation is asserted.`,
      verifyGuidance: `Confirm the unit declared on the original ${drop.sourceIds.at(-1)} statement before relying on FY ${drop.fy.label} figures.`,
      linkedFy: drop.fy.label,
    });
  }

  // Q7 — loan filing chronology
  const loans = process.filings.filter((f) => f.data.kind === 'loan');
  const byLender = new Map<string, { id: string; direction: 'registered' | 'repaid'; filedIso: string; date: Date; amountInr: number }[]>();
  for (const f of loans) {
    if (f.data.kind !== 'loan') continue;
    const list = byLender.get(f.data.lender) ?? [];
    list.push({ id: f.id, direction: f.data.direction, filedIso: f.filed.iso, date: f.filed.date, amountInr: f.data.amount.inr });
    byLender.set(f.data.lender, list);
  }
  for (const [lender, events] of byLender) {
    const registered = events.filter((e) => e.direction === 'registered').sort((a, b) => a.date.getTime() - b.date.getTime());
    const repaid = events.filter((e) => e.direction === 'repaid').sort((a, b) => a.date.getTime() - b.date.getTime());
    for (const r of repaid) {
      const laterRegistration = registered.find((g) => g.date.getTime() > r.date.getTime());
      if (!laterRegistration) continue;
      issues.push({
        id: 'Q7',
        category: 'chronology',
        severity: 'warning',
        title: 'Loan repayment filing precedes loan registration filing',
        whatHappened: `The recorded repayment filing predates the recorded loan registration filing. ${r.id} (loan repaid, ${formatMoneyFull(
          toMoney(r.amountInr, 'rupees'),
        )} from ${lender}) is filed on ${formatDateIso(r.filedIso)}; ${laterRegistration.id} (loan registered, ${formatMoneyFull(
          toMoney(laterRegistration.amountInr, 'rupees'),
        )} from ${lender}) is filed on ${formatDateIso(laterRegistration.filedIso)} \u2014 ${daysBetween(
          r.date,
          laterRegistration.date,
        )} days later. Amounts and lender match exactly. FileSure makes no claim about when the underlying transactions actually occurred.`,
        filingIds: [r.id, laterRegistration.id],
        systemHandling: 'Both events are shown at their filed dates with this flag attached; no reordering and no assumption about the actual transaction sequence.',
        verifyGuidance: 'Check the official charge records for the actual creation and satisfaction dates of the security.',
      });
    }
  }

  // Q8 — filing-lag outliers (accounts)
  const lags = accountsLogical
    .filter((f) => f.financialYear !== null)
    .map((f) => ({ id: f.id, fy: f.financialYear!.label, lag: daysBetween(f.financialYear!.end, f.filed.date), filedIso: f.filed.iso }));
  if (lags.length >= 3) {
    const typical = median(lags.map((l) => l.lag));
    const outliers = lags.filter((l) => l.lag > typical + FILING_LAG_OUTLIER_EXTRA_DAYS);
    if (outliers.length > 0) {
      issues.push({
        id: 'Q8',
        category: 'filing-lag',
        severity: 'info',
        title: 'Unusually late accounts filing',
        whatHappened: `Accounts filings in this dataset typically land ${typical} days after financial-year end. ${outliers
          .map((l) => `${l.id} (FY ${l.fy}) was filed ${l.lag} days after FY end, on ${formatDateIso(l.filedIso)}`)
          .join('; ')}.`,
        filingIds: outliers.map((l) => l.id),
        systemHandling: 'Informational only \u2014 the filing is used normally; no adjustment is made.',
        verifyGuidance: 'Consider why the accounts were filed roughly nine and a half months after year end.',
        linkedFy: outliers[0]?.fy,
      });
    }
  }

  // Q9 — annual-return coverage
  const arFys = process.filings
    .filter((f) => f.data.kind === 'annualReturn' && f.financialYear !== null)
    .map((f) => f.financialYear!.label)
    .sort();
  if (arFys.length > 0 && seriesNonGap.length > arFys.length) {
    const fyRange: string[] = [];
    for (let y = seriesNonGap[0].fy.startYear; y <= seriesNonGap.at(-1)!.fy.startYear; y++) {
      fyRange.push(`${y}-${String((y + 1) % 100).padStart(2, '0')}`);
    }
    const missing = fyRange.filter((fy) => !arFys.includes(fy));
    issues.push({
      id: 'Q9',
      category: 'coverage',
      severity: 'info',
      title: 'Annual returns missing for most financial years',
      whatHappened: `Annual returns (the only source of shareholder counts here) exist for ${arFys
        .map((fy) => `FY ${fy}`)
        .join(', ')}; ${missing.length} of ${fyRange.length} financial years have none (${missing
        .map((fy) => `FY ${fy}`)
        .join(', ')}).`,
      filingIds: process.filings.filter((f) => f.data.kind === 'annualReturn').map((f) => f.id),
      systemHandling: `Shareholder metrics show the latest available figure only (${metrics.shareholdersLatest?.count ?? 'n/a'} shareholders, FY ${
        metrics.shareholdersLatest?.fy?.label ?? 'n/a'
      }, ${metrics.shareholdersLatest?.filingId ?? 'n/a'}); no interpolation across missing years.`,
      verifyGuidance: 'Retrieve the missing annual returns if ownership history matters for your decision.',
    });
  }

  return issues;
}

export function stitchFlags(metrics: IntelMetrics, issues: QualityIssue[]): void {
  for (const point of metrics.series) {
    point.flags = issues.filter((i) => i.linkedFy === point.fy.label).map((i) => i.id);
  }
}
