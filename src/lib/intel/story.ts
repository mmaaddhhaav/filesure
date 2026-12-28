import type { ProcessResult, NormalizedFiling } from '../types';
import { parseFyLabel } from '../pipeline/dates';
import type { FilingDate } from '../pipeline/dates';
import type { IntelMetrics } from './metrics';
import type { QualityIssue } from './quality';
import { formatMoneyCompact, formatMoneyCompactAbs, formatPct } from '../format';

/**
 * Company timeline (Stage 3, Part A.3). Events come from filings + gap
 * markers; every event carries the filing IDs behind it and any quality
 * findings that touch it. Same-day director departure/appointment merge into
 * one board-change event.
 */

export type EventKind =
  | 'incorporation'
  | 'accounts'
  | 'revision'
  | 'annual-return'
  | 'capital'
  | 'loan'
  | 'board'
  | 'gap';

export interface StoryEvent {
  id: string;
  date: FilingDate;
  filingIds: string[];
  kind: EventKind;
  title: string;
  detail: string;
  significance: 'high' | 'medium' | 'low';
  issueIds: string[];
  fyLabel?: string;
}

function describeFiling(f: NormalizedFiling): { title: string; detail: string } | null {
  switch (f.data.kind) {
    case 'incorporation': {
      const directors = f.data.directors.join(' and ');
      return {
        title: 'Company incorporated',
        detail: `Incorporated with initial share capital of ${formatMoneyCompact(f.data.capital)} and a two-member board: ${directors}.`,
      };
    }
    case 'annualReturn': {
      const fy = f.financialYear ? ` for FY ${f.financialYear.label}` : '';
      return {
        title: 'Annual return filed',
        detail: `${f.data.shareholders} shareholder${f.data.shareholders === 1 ? '' : 's'} on record${fy}.`,
      };
    }
    case 'shareAllotment':
      return {
        title: 'Capital raised',
        detail: `${formatMoneyCompact(f.data.raised)} raised through the allotment of ${f.data.shares.toLocaleString(
          'en-IN',
        )} shares (implied ${formatMoneyCompact(f.data.impliedPricePerShare)} per share, as filed).`,
      };
    case 'loan':
      return f.data.direction === 'registered'
        ? { title: 'Loan registered', detail: `A loan of ${formatMoneyCompact(f.data.amount)} from ${f.data.lender} was registered.` }
        : { title: 'Loan repaid', detail: `A loan of ${formatMoneyCompact(f.data.amount)} from ${f.data.lender} was repaid.` };
    case 'director':
      return f.data.direction === 'joined'
        ? { title: 'Director appointed', detail: `${f.data.name} joined the board.` }
        : { title: 'Director departed', detail: `${f.data.name} left the board.` };
    case 'accounts': {
      const basis = f.supersedes ? ' (revised figures)' : f.supersededBy ? ' (later revised)' : '';
      return {
        title: `FY ${f.financialYear?.label ?? '?'} accounts filed${basis}`,
        detail: `Revenue ${formatMoneyCompact(f.data.revenue)} · profit ${formatMoneyCompact(f.data.profit)} · margin ${formatPct(
          f.data.revenue.inr !== 0 ? f.data.profit.inr / f.data.revenue.inr : null,
        )}.`,
      };
    }
    default:
      return null;
  }
}

export function buildStory(process: ProcessResult, metrics: IntelMetrics, issues: QualityIssue[]): StoryEvent[] {
  type Draft = Omit<StoryEvent, 'id' | 'issueIds'> & { sortKey: number };
  const drafts: Draft[] = [];

  // Filings (already date-sorted) → events, merging same-day director changes.
  const filings = process.filings;
  const mergedDirectors = new Set<number>();
  for (let i = 0; i < filings.length; i++) {
    const f = filings[i];
    if (mergedDirectors.has(f.recordIndex)) continue;

    // Merge same-day departure + appointment into one board-change event.
    if (f.data.kind === 'director') {
      const fDir = f.data.direction;
      const twinIdx = filings.findIndex((g, gi) => {
        if (gi <= i || g.filed.iso !== f.filed.iso || g.data.kind !== 'director') return false;
        return g.data.direction !== fDir;
      });
      if (twinIdx !== -1) {
        const twin = filings[twinIdx];
        mergedDirectors.add(twin.recordIndex);
        const leaver = fDir === 'left' ? f : twin;
        const joiner = fDir === 'left' ? twin : f;
        if (leaver.data.kind === 'director' && joiner.data.kind === 'director') {
          drafts.push({
            date: f.filed,
            filingIds: [leaver.id, joiner.id],
            kind: 'board',
            title: 'Board change',
            detail: `${leaver.data.name} departed and ${joiner.data.name} joined the board on the same day.`,
            significance: 'medium',
            sortKey: f.filed.date.getTime() * 100 + f.recordIndex,
          });
          continue;
        }
      }
    }

    // Revision events get dedicated copy; the superseded filing still appears.
    if (f.data.kind === 'accounts' && f.supersedes) {
      const original = filings.find((g) => g.id === f.supersedes);
      const od = original?.data.kind === 'accounts' ? original.data : null;
      const rd = f.data;
      drafts.push({
        date: f.filed,
        filingIds: [f.id, f.supersedes],
        kind: 'revision',
        title: `Accounts revised for FY ${f.financialYear?.label}`,
        detail: `Restates ${f.supersedes}${
          od ? `: revenue ${formatPct((rd.revenue.inr - od.revenue.inr) / od.revenue.inr, { signed: true })} to ${formatMoneyCompact(
            rd.revenue,
          )}, profit ${formatPct((rd.profit.inr - od.profit.inr) / od.profit.inr, { signed: true })} to ${formatMoneyCompactAbs(
            rd.profit,
          )}` : ''
        }. FileSure uses the revised figures for headline metrics and keeps the original on file.`,
        significance: 'high',
        fyLabel: f.financialYear?.label,
        sortKey: f.filed.date.getTime() * 100 + f.recordIndex,
      });
      continue;
    }

    // Accounts filings: use the year's full narrative (milestones included).
    if (f.data.kind === 'accounts') {
      const point = metrics.series.find((p) => !p.gap && p.sourceIds.includes(f.id));
      let significance: 'high' | 'medium' | 'low' = 'medium';
      if (point) {
        if ((point.profit?.inr ?? 0) < 0) significance = 'high';
        if (point.revenueGrowth !== null && point.revenueGrowth <= -0.9) significance = 'high';
        if (point.fy.label === metrics.latest?.fy.label) significance = 'high';
        if (point.narrative.includes('first profitable year') || point.narrative.includes('crossed')) significance = 'high';
      }
      if (f.supersededBy) {
        significance = 'medium';
        const short = describeFiling(f);
        drafts.push({
          date: f.filed,
          filingIds: [f.id],
          kind: 'accounts',
          title: `FY ${f.financialYear?.label ?? '?'} accounts filed (later revised)`,
          detail: `${short?.detail ?? ''} These figures were later superseded by ${f.supersededBy}; see the revision event.`,
          significance,
          fyLabel: f.financialYear?.label ?? undefined,
          sortKey: f.filed.date.getTime() * 100 + f.recordIndex,
        });
        continue;
      }
      drafts.push({
        date: f.filed,
        filingIds: [f.id],
        kind: 'accounts',
        title: `FY ${f.financialYear?.label ?? '?'} accounts`,
        detail: point ? point.narrative : (describeFiling(f)?.detail ?? ''),
        significance,
        fyLabel: f.financialYear?.label ?? undefined,
        sortKey: f.filed.date.getTime() * 100 + f.recordIndex,
      });
      continue;
    }

    const desc = describeFiling(f);
    if (!desc) continue;
    let significance: 'high' | 'medium' | 'low' = 'medium';
    if (f.data.kind === 'incorporation' || f.data.kind === 'shareAllotment' || f.data.kind === 'loan') significance = 'high';
    if (f.data.kind === 'annualReturn') significance = 'low';
    drafts.push({
      date: f.filed,
      filingIds: [f.id],
      kind:
        f.data.kind === 'annualReturn'
          ? 'annual-return'
          : f.data.kind === 'shareAllotment'
            ? 'capital'
            : f.data.kind === 'loan'
              ? 'loan'
              : f.data.kind === 'director'
                ? 'board'
                : 'incorporation',
      title: desc.title,
      detail: desc.detail,
      significance,
      fyLabel: f.financialYear?.label ?? undefined,
      sortKey: f.filed.date.getTime() * 100 + f.recordIndex,
    });
  }

  // Gap markers for missing financial years (dated at the FY boundary, which
  // is definitional — not a filing date).
  for (const gapLabel of metrics.gaps) {
    const fy = parseFyLabel(gapLabel);
    if (!fy) continue;
    drafts.push({
      date: { original: '', iso: '', format: 'iso', ambiguous: false, date: fy.end },
      filingIds: [],
      kind: 'gap',
      title: `No accounts filed for FY ${fy.label}`,
      detail: `The timeline continues with the next available filing. This year appears as a gap \u2014 never as zero \u2014 in all charts and metrics.`,
      significance: 'medium',
      fyLabel: fy.label,
      sortKey: fy.end.getTime() * 100 + 9999,
    });
  }

  drafts.sort((a, b) => a.sortKey - b.sortKey);

  // Stitch issues onto events by filing-ID overlap (gap events → linkedFy).
  return drafts.map((d, i) => {
    const issueIds = issues
      .filter((iss) => iss.filingIds.some((id) => d.filingIds.includes(id)))
      .map((iss) => iss.id);
    if (d.kind === 'gap' && d.fyLabel) {
      for (const iss of issues) if (iss.linkedFy === d.fyLabel && !issueIds.includes(iss.id)) issueIds.push(iss.id);
    }
    return {
      id: `E${i + 1}`,
      date: d.date,
      filingIds: d.filingIds,
      kind: d.kind,
      title: d.title,
      detail: d.detail,
      significance: d.significance,
      issueIds,
      fyLabel: d.fyLabel,
    };
  });
}
