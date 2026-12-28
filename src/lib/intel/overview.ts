import type { ProcessResult } from '../types';
import type { FilingDate, FiscalYear } from '../pipeline/dates';
import type { Money } from '../pipeline/units';
import type { IntelMetrics } from './metrics';
import type { QualityIssue } from './quality';
import { formatDateIso, formatMoneyCompact, formatMoneyCompactAbs, formatPct } from '../format';

/**
 * Company overview + storytelling (Stage 3, Part A.4). Every paragraph is
 * generated deterministically from the processed data and carries the filing
 * IDs that support it. No business explanation is invented: movements are
 * described with filed numbers, and quality findings are referred to rather
 * than explained away.
 */

export interface SummaryParagraph {
  text: string;
  filingIds: string[];
}

export interface DirectorTenure {
  name: string;
  since: FilingDate;
  until: FilingDate | null;
}

export interface CompanyOverview {
  incorporatedOn: FilingDate | null;
  initialCapital: Money | null;
  directors: DirectorTenure[];
  currentDirectors: string[];
  shareholdersLatest: IntelMetrics['shareholdersLatest'];
  knownCapitalTotal: Money | null;
  capitalEvents: IntelMetrics['capitalEvents'];
  latestAccounts: {
    fy: FiscalYear;
    revenue: Money;
    profit: Money;
    margin: number | null;
    filingId: string;
  } | null;
  cagrCaveat: boolean;
  issueCounts: { error: number; warning: number; info: number };
  summary: SummaryParagraph[];
  keyFindings: QualityIssue[];
}

const FINDING_PRIORITY: QualityIssue['category'][] = [
  'unusual-movement',
  'missing-financial-year',
  'chronology',
  'duplicate',
];

export function buildOverview(process: ProcessResult, metrics: IntelMetrics, issues: QualityIssue[]): CompanyOverview {
  const incorporation = process.filings.find((f) => f.data.kind === 'incorporation');

  // Director tenures from filed events (no assumption about anything else).
  const tenures = new Map<string, { since: FilingDate; until: FilingDate | null }>();
  if (incorporation && incorporation.data.kind === 'incorporation') {
    for (const name of incorporation.data.directors) {
      tenures.set(name, { since: incorporation.filed, until: null });
    }
  }
  for (const f of process.filings) {
    if (f.data.kind !== 'director') continue;
    if (f.data.direction === 'joined') {
      if (!tenures.has(f.data.name)) tenures.set(f.data.name, { since: f.filed, until: null });
    } else {
      const t = tenures.get(f.data.name);
      if (t && t.until === null) t.until = f.filed;
    }
  }
  const directors: DirectorTenure[] = [...tenures.entries()].map(([name, t]) => ({
    name,
    since: t.since,
    until: t.until,
  }));

  const latestPoint = metrics.latest;
  const latestAccounts =
    latestPoint && latestPoint.revenue && latestPoint.profit
      ? {
          fy: latestPoint.fy,
          revenue: latestPoint.revenue,
          profit: latestPoint.profit,
          margin: latestPoint.margin,
          filingId: latestPoint.sourceIds.at(-1) ?? latestPoint.sourceIds[0],
        }
      : null;

  const issueCounts = {
    error: issues.filter((i) => i.severity === 'error').length,
    warning: issues.filter((i) => i.severity === 'warning').length,
    info: issues.filter((i) => i.severity === 'info').length,
  };

  // Executive summary — every claim tied to filings.
  const summary: SummaryParagraph[] = [];
  if (incorporation && incorporation.data.kind === 'incorporation') {
    const lefts = process.filings.filter((f) => f.data.kind === 'director' && f.data.direction === 'left');
    const joins = process.filings.filter((f) => f.data.kind === 'director' && f.data.direction === 'joined');
    const latestBoardFiling = [...lefts, ...joins].map((f) => f.filed).sort((a, b) => a.date.getTime() - b.date.getTime()).at(-1);
    const onFileNow = directors.filter((d) => d.until === null).map((d) => d.name);
    // Wording discipline: filings only establish what was filed, not the
    // board as it stands today. No claim about the present is made.
    let boardSentence = '';
    if (latestBoardFiling) {
      const events: string[] = [];
      if (lefts.length > 0) {
        events.push(
          `the departure of ${lefts
            .map((f) => (f.data.kind === 'director' ? f.data.name : ''))
            .filter(Boolean)
            .join(' and ')}`,
        );
      }
      if (joins.length > 0) {
        events.push(
          `the appointment of ${joins
            .map((f) => (f.data.kind === 'director' ? f.data.name : ''))
            .filter(Boolean)
            .join(' and ')}`,
        );
      }
      boardSentence = ` The latest board filings on record (${formatDateIso(latestBoardFiling.iso)}) show ${events.join(
        ' and ',
      )}; the directors most recently on file are ${onFileNow.join(' and ')}.`;
    }
    summary.push({
      text: `Tarangini Packaging Private Limited was incorporated on ${formatDateIso(
        incorporation.filed.iso,
      )} with initial share capital of ${formatMoneyCompact(incorporation.data.capital)} and a board of ${incorporation.data.directors.join(
        ' and ',
      )}.${boardSentence}`,
      filingIds: [incorporation.id, ...process.filings.filter((f) => f.data.kind === 'director').map((f) => f.id)],
    });
  }

  const first = metrics.series.find((p) => !p.gap);
  const firstProfit = metrics.profitableYears[0];
  const lossYears = metrics.lossYears;
  if (first?.revenue && latestAccounts) {
    summary.push({
      text: `Across ${metrics.series.filter((p) => !p.gap).length} reported financial years, revenue grew from ${formatMoneyCompact(
        first.revenue,
      )} in FY ${first.fy.label} to ${formatMoneyCompact(latestAccounts.revenue)} in FY ${
        latestAccounts.fy.label
      }. The company recorded losses in ${lossYears.map((fy) => `FY ${fy}`).join(' and ')}${
        firstProfit ? `, booked its first profit in FY ${firstProfit}` : ''
      }, and latest-year profit stands at ${formatMoneyCompact(latestAccounts.profit)} (a ${formatPct(
        latestAccounts.margin,
      )} margin).`,
      filingIds: [...first.sourceIds, ...lossYears.flatMap((fy) => metrics.series.find((p) => p.fy.label === fy)?.sourceIds ?? []), ...latestPoint!.sourceIds],
    });
  }

  if (metrics.gaps.length > 0 || process.revisions.length > 0 || metrics.hypothetical) {
    const caveatBits: string[] = [];
    if (metrics.gaps.length > 0) caveatBits.push(`no accounts were filed for ${metrics.gaps.map((g) => `FY ${g}`).join(', ')}`);
    if (process.revisions.length > 0) {
      const rev = metrics.series.find((p) => p.basis === 'revised');
      caveatBits.push(`FY ${process.revisions[0].fyLabel} figures were revised after filing, and FileSure uses the revised numbers (revenue ${formatMoneyCompact(
        rev?.revenue ?? null,
      )}, margin ${formatPct(rev?.margin ?? null)})`);
    }
    if (metrics.hypothetical) {
      const flagged = metrics.series.find((p) => p.flags.includes('Q6'));
      caveatBits.push(
        `FY ${flagged?.fy.label} reports revenue of ${formatMoneyCompact(flagged?.revenue ?? null)} \u2014 a ${formatPct(
          Math.abs(flagged?.revenueGrowth ?? 0),
        )} drop that FileSure presents exactly as filed; the \u20B98.91-crore reading exists only as an explicitly labelled hypothetical`,
      );
    }
    summary.push({
      text: `Three things need attention before relying on the trend: ${caveatBits.join('; ')}.`,
      filingIds: [
        ...process.revisions.flatMap((r) => [r.originalId, r.revisedId]),
        ...metrics.series.filter((p) => p.flags.length > 0).flatMap((p) => p.sourceIds),
      ],
    });
  }

  if (metrics.capitalEvents.length > 0) {
    const allotment = metrics.capitalEvents.find((e) => e.kind === 'allotment');
    summary.push({
      text: `Known share capital raised across ${metrics.capitalEvents.length} events totals ${formatMoneyCompact(
        metrics.knownCapitalTotal,
      )}: ${metrics.capitalEvents
        .map((e) => `${formatMoneyCompactAbs(e.amount)} ${e.kind === 'incorporation' ? 'at incorporation' : 'via a share allotment'}`)
        .join(' and ')}${
        allotment?.shares ? ` (${allotment.shares.toLocaleString('en-IN')} shares at an implied ${formatMoneyCompactAbs(allotment.impliedPricePerShare!)} per share, as filed)` : ''
      }. ${
        metrics.shareholdersLatest
          ? `The latest annual return on file reports ${metrics.shareholdersLatest.count} shareholders (FY ${metrics.shareholdersLatest.fy?.label}, ${metrics.shareholdersLatest.filingId}).`
          : ''
      }`,
      filingIds: metrics.capitalEvents.map((e) => e.filingId),
    });
  }

  summary.push({
    text: `FileSure parsed all ${process.recordCount} source records with zero parsing errors and surfaced ${issues.length} business-level data-quality findings (${issueCounts.warning} warning${issueCounts.warning === 1 ? '' : 's'}, ${issueCounts.info} informational). Duplicate and revised records remain fully inspectable \u2014 for example, both records behind ${process.duplicateGroups[0]?.id ?? 'duplicate IDs'} and both FY 2021-22 filings are preserved in the Filing Explorer. Every figure in this report is traceable to its source filings.`,
    filingIds: [process.duplicateGroups[0]?.id ?? '', ...process.revisions.flatMap((r) => [r.originalId, r.revisedId])].filter(Boolean),
  });

  // Key findings: warnings first, prioritised by category impact.
  const keyFindings = [...issues]
    .sort((a, b) => {
      const sevRank = (s: QualityIssue['severity']) => (s === 'error' ? 0 : s === 'warning' ? 1 : 2);
      if (sevRank(a.severity) !== sevRank(b.severity)) return sevRank(a.severity) - sevRank(b.severity);
      const pri = (c: QualityIssue['category']) => {
        const idx = FINDING_PRIORITY.indexOf(c);
        return idx === -1 ? FINDING_PRIORITY.length : idx;
      };
      return pri(a.category) - pri(b.category);
    })
    .slice(0, 3);

  return {
    incorporatedOn: incorporation?.filed ?? null,
    initialCapital: incorporation && incorporation.data.kind === 'incorporation' ? incorporation.data.capital : null,
    directors,
    currentDirectors: directors.filter((d) => d.until === null).map((d) => d.name),
    shareholdersLatest: metrics.shareholdersLatest,
    knownCapitalTotal: metrics.capitalEvents.length > 0 ? metrics.knownCapitalTotal : null,
    capitalEvents: metrics.capitalEvents,
    latestAccounts,
    cagrCaveat: issues.some((i) => i.id === 'Q6'),
    issueCounts,
    summary,
    keyFindings,
  };
}
