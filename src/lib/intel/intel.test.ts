import { describe, expect, it } from 'vitest';
import rawDataset from '../../data/filings.json';
import { buildIntel } from './index';

const intel = buildIntel(rawDataset);
const { metrics, issues, story, overview, process } = intel;
const point = (fy: string) => metrics.series.find((p) => p.fy.label === fy)!;

describe('financial series (all values verified by exact arithmetic in Stage 1)', () => {
  it('builds 9 FY points including the FY 2020-21 gap', () => {
    expect(metrics.series).toHaveLength(9);
    const gap = point('2020-21');
    expect(gap.gap).toBe(true);
    expect(gap.revenue).toBeNull();
    expect(gap.profit).toBeNull();
    expect(gap.revenueGrowth).toBeNull();
    expect(gap.margin).toBeNull();
    expect(metrics.gaps).toEqual(['2020-21']);
  });

  it('normalizes revenue per FY as filed (mixed units)', () => {
    expect(point('2016-17').revenue!.inr).toBe(1_840_000);
    expect(point('2017-18').revenue!.inr).toBe(9_640_000);
    expect(point('2018-19').revenue!.inr).toBe(21_470_000);
    expect(point('2019-20').revenue!.inr).toBe(19_830_000);
    expect(point('2021-22').revenue!.inr).toBe(41_290_000);
    expect(point('2022-23').revenue!.inr).toBe(63_800_000);
    expect(point('2023-24').revenue!.inr).toBe(891_000); // as filed — never corrected
    expect(point('2024-25').revenue!.inr).toBe(112_460_000);
  });

  it('computes growth and margins exactly (2dp checks)', () => {
    expect(point('2017-18').revenueGrowth).toBeCloseTo(4.2391304348, 6);
    expect(point('2018-19').revenueGrowth).toBeCloseTo(1.2271784232, 6);
    expect(point('2019-20').revenueGrowth).toBeCloseTo(-0.0763856544, 6);
    expect(point('2021-22').revenueGrowth).toBeCloseTo(1.0821986889, 6);
    expect(point('2022-23').revenueGrowth).toBeCloseTo(0.5451683216, 6);
    expect(point('2023-24').revenueGrowth).toBeCloseTo(-0.9860344828, 6);
    expect(point('2024-25').revenueGrowth).toBeCloseTo(125.2177328844, 6);
    expect(point('2016-17').margin).toBeCloseTo(-0.1684782609, 6);
    expect(point('2021-22').margin).toBeCloseTo(0.0721724388, 6);
    expect(point('2024-25').margin).toBeCloseTo(0.0909656767, 6);
  });

  it('labels growth across the missing year as a 2-year span', () => {
    const p = point('2021-22');
    expect(p.revenueGrowthSpan).toBe(2);
    expect(p.narrative).toContain('over 2 years');
  });

  it('skips profit growth on sign flips; computes it when both years are profitable', () => {
    expect(point('2017-18').profitGrowth).toBeNull(); // loss → profit
    expect(point('2019-20').profitGrowth).toBeNull(); // profit → loss
    expect(point('2022-23').profitGrowth).toBeCloseTo(0.8120805369, 6);
    expect(point('2018-19').profitGrowth).toBeCloseTo(3.4390243902, 6);
  });

  it('uses the revised filing for FY 2021-22 and records the basis', () => {
    const p = point('2021-22');
    expect(p.basis).toBe('revised');
    expect(p.sourceIds).toEqual(['S1166', 'S1171']);
  });

  it('identifies the latest year, profitable and loss years', () => {
    expect(metrics.latest?.fy.label).toBe('2024-25');
    expect(metrics.profitableYears).toEqual(['2017-18', '2018-19', '2021-22', '2022-23', '2023-24', '2024-25']);
    expect(metrics.lossYears).toEqual(['2016-17', '2019-20']);
  });

  it('computes CAGR over 8 FY intervals (with distortion caveat driven by Q6)', () => {
    expect(metrics.cagr?.value).toBeCloseTo(0.6722, 3);
    expect(metrics.cagr?.years).toBe(8);
    expect(overview.cagrCaveat).toBe(true);
  });

  it('summarizes capital and shareholders without inventing totals (₹1.00 L + ₹45.00 L = ₹46.00 L — corrects the Stage 1 note)', () => {
    expect(metrics.knownCapitalTotal.inr).toBe(4_600_000);
    expect(metrics.capitalEvents).toHaveLength(2);
    expect(metrics.shareholdersLatest).toEqual({ count: 5, fy: expect.anything(), filingId: 'S1205' });
    expect(metrics.shareholdersLatest?.fy?.label).toBe('2022-23');
  });

  it('provides the clearly-labelled hypothetical scenario for S1239-as-crores', () => {
    const hyp = metrics.hypothetical;
    expect(hyp).not.toBeNull();
    expect(hyp!.note).toContain('Hypothetical comparison only');
    const drop = hyp!.series.find((p) => p.fy.label === '2023-24')!;
    expect(drop.revenue!.inr).toBe(89_100_000);
    expect(drop.revenueGrowth).toBeCloseTo(0.3965517241, 6);
    expect(drop.margin).toBeCloseTo(point('2023-24').margin!, 6); // margin unchanged
    const next = hyp!.series.find((p) => p.fy.label === '2024-25')!;
    expect(next.revenueGrowth).toBeCloseTo(0.2621773288, 6);
    // Primary series is untouched by the hypothetical.
    expect(point('2023-24').revenue!.inr).toBe(891_000);
  });
});

describe('data-quality findings (the nine from the Stage 1 audit)', () => {
  it('produces exactly Q1–Q9 with expected severities', () => {
    expect(issues.map((i) => i.id)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8', 'Q9']);
    expect(issues.filter((i) => i.severity === 'warning').map((i) => i.id)).toEqual(['Q1', 'Q5', 'Q6', 'Q7']);
    expect(issues.filter((i) => i.severity === 'info').map((i) => i.id)).toEqual(['Q2', 'Q3', 'Q4', 'Q8', 'Q9']);
  });

  it('flags the duplicate with both date serializations', () => {
    const q1 = issues.find((i) => i.id === 'Q1')!;
    expect(q1.filingIds).toEqual(['S1081']);
    expect(q1.whatHappened).toContain('"29/10/2019"');
    expect(q1.whatHappened).toContain('"2019-10-29"');
    expect(q1.systemHandling).toContain('Collapsed into one logical filing');
  });

  it('recounts units at both levels (the Stage 1 correction)', () => {
    const q3 = issues.find((i) => i.id === 'Q3')!;
    expect(q3.whatHappened).toContain('1 in rupees, 8 in lakhs, 1 in crores across 10 records');
    expect(q3.whatHappened).toContain('(1/7/1 across 9 logical filings');
  });

  it('states the revision with exact deltas', () => {
    const q4 = issues.find((i) => i.id === 'Q4')!;
    expect(q4.filingIds).toEqual(['S1166', 'S1171']);
    expect(q4.whatHappened).toContain('+2.48%');
    expect(q4.whatHappened).toContain('\u22125.40%');
    expect(q4.linkedFy).toBe('2021-22');
  });

  it('reports the missing financial year', () => {
    const q5 = issues.find((i) => i.id === 'Q5')!;
    expect(q5.title).toContain('FY 2020-21');
    expect(q5.systemHandling).toContain('never zero');
  });

  it('describes the unusual movement as-filed with a hypothesis, never fraud', () => {
    const q6 = issues.find((i) => i.id === 'Q6')!;
    expect(q6.severity).toBe('warning');
    expect(q6.whatHappened).toContain('\u20B98,91,000');
    expect(q6.whatHappened).toContain('98.60%');
    expect(q6.whatHappened).toContain('12,521.77%');
    expect(q6.whatHappened).toContain('8.46% \u2192 8.64% \u2192 9.10%'); // margin continuity
    expect(q6.whatHappened).toContain('possible unit mislabel');
    expect(q6.systemHandling).toContain('exactly as filed');
    for (const i of issues) expect(i.whatHappened + i.title + i.systemHandling).not.toMatch(/fraud/i);
    expect(q6.filingIds).toEqual(['S1239', 'S1204', 'S1266']);
  });

  it('uses the approved wording for the loan chronology finding', () => {
    const q7 = issues.find((i) => i.id === 'Q7')!;
    expect(q7.whatHappened).toContain(
      'The recorded repayment filing predates the recorded loan registration filing.',
    );
    expect(q7.whatHappened).toContain('204 days later');
    expect(q7.systemHandling).toContain('no assumption about the actual transaction sequence');
    expect(q7.filingIds).toEqual(['S1190', 'S1102']);
  });

  it('flags the late filing against the dataset-typical lag', () => {
    const q8 = issues.find((i) => i.id === 'Q8')!;
    expect(q8.filingIds).toEqual(['S1129']);
    expect(q8.whatHappened).toContain('287 days');
    expect(q8.whatHappened).toContain('typically land 213 days');
  });

  it('reports annual-return coverage gaps', () => {
    const q9 = issues.find((i) => i.id === 'Q9')!;
    expect(q9.whatHappened).toContain('6 of 9 financial years have none');
    expect(q9.systemHandling).toContain('5 shareholders');
  });

  it('stitches issue flags onto the right FY points', () => {
    expect(point('2023-24').flags).toContain('Q6');
    expect(point('2020-21').flags).toContain('Q5');
    expect(point('2021-22').flags).toContain('Q4');
    expect(point('2019-20').flags).toContain('Q8');
    expect(point('2022-23').flags).toEqual([]);
  });

  it('keeps every finding traceable to real filings and to verify guidance', () => {
    const allIds = new Set(process.rawFilings.map((f) => f.id));
    for (const issue of issues) {
      for (const id of issue.filingIds) expect(allIds.has(id)).toBe(true);
      expect(issue.verifyGuidance.length).toBeGreaterThan(10);
      expect(issue.systemHandling.length).toBeGreaterThan(10);
    }
  });
});

describe('company story', () => {
  it('sorts events by filed date and anchors on incorporation', () => {
    expect(story[0].kind).toBe('incorporation');
    expect(story[0].filingIds).toEqual(['S1001']);
    for (let i = 1; i < story.length; i++) {
      expect(story[i - 1].date.date.getTime()).toBeLessThanOrEqual(story[i].date.date.getTime());
    }
  });

  it('merges the same-day board change into one event with both filing IDs', () => {
    const board = story.filter((e) => e.kind === 'board');
    expect(board).toHaveLength(1);
    expect(board[0].filingIds).toEqual(['S1130', 'S1131']);
    expect(board[0].detail).toContain('Arvind Rao departed and Farah Khan joined');
  });

  it('includes the gap marker and the revision event with issues attached', () => {
    const gap = story.find((e) => e.kind === 'gap');
    expect(gap?.title).toContain('FY 2020-21');
    expect(gap?.issueIds).toContain('Q5');
    const revision = story.find((e) => e.kind === 'revision');
    expect(revision?.filingIds).toEqual(['S1171', 'S1166']);
    expect(revision?.issueIds).toContain('Q4');
  });

  it('marks the loan events with the chronology finding', () => {
    const repaid = story.find((e) => e.filingIds.includes('S1190'));
    expect(repaid?.issueIds).toContain('Q7');
    // In file order S1190 comes last, but the story sorts by filed date:
    const repaidIdx = story.findIndex((e) => e.filingIds.includes('S1190'));
    const regIdx = story.findIndex((e) => e.filingIds.includes('S1102'));
    expect(repaidIdx).toBeLessThan(regIdx);
  });

  it('highlights milestones in the narratives', () => {
    const firstProfit = story.find((e) => e.filingIds.includes('S1042'))!;
    expect(firstProfit.detail).toContain('first profitable year');
    const firstCr = story.find((e) => e.filingIds.includes('S1081'))!;
    expect(firstCr.detail).toContain('\u20B91 crore');
  });

  it('gives every event at least one traceable source or an explicit gap marker', () => {
    for (const e of story) {
      if (e.kind === 'gap') {
        expect(e.filingIds).toEqual([]);
      } else {
        expect(e.filingIds.length).toBeGreaterThan(0);
      }
      expect(e.issueIds.every((id) => issues.some((i) => i.id === id))).toBe(true);
    }
  });
});

describe('executive summary', () => {
  it('generates paragraphs where every claim carries filing support', () => {
    expect(overview.summary.length).toBeGreaterThanOrEqual(4);
    const allIds = new Set(process.rawFilings.map((f) => f.id));
    for (const p of overview.summary) {
      expect(p.filingIds.length).toBeGreaterThan(0);
      for (const id of p.filingIds) expect(allIds.has(id)).toBe(true);
    }
  });

  it('covers incorporation, arc, caveats and capital in plain English', () => {
    const joined = overview.summary.map((p) => p.text).join(' ');
    expect(joined).toContain('incorporated on 11 Jul 2016');
    expect(joined).toContain('first profit in FY 2017-18');
    expect(joined).toContain('\u20B98.91-crore reading exists only as an explicitly labelled hypothetical');
    expect(joined).toContain('\u20B946.00 L');
  });

  it('grounds the board statement in filings and never claims the present-day board', () => {
    const joined = overview.summary.map((p) => p.text).join(' ');
    expect(joined).toContain('The latest board filings on record (2 Dec 2020) show the departure of Arvind Rao and the appointment of Farah Khan');
    expect(joined).toContain('the directors most recently on file are Meera Joshi and Farah Khan');
    expect(joined).not.toMatch(/\btoday\b/i);
    expect(joined).not.toContain('known board');
  });

  it('reconstructs director tenures from filings only', () => {
    expect([...overview.currentDirectors].sort()).toEqual(['Farah Khan', 'Meera Joshi']);
    const arvind = overview.directors.find((d) => d.name === 'Arvind Rao')!;
    expect(arvind.until?.iso).toBe('2020-12-02');
    expect(arvind.since.iso).toBe('2016-07-11');
  });

  it('prioritises the three headline findings', () => {
    expect(overview.keyFindings.map((f) => f.id)).toEqual(['Q6', 'Q5', 'Q7']);
    expect(overview.issueCounts).toEqual({ error: 0, warning: 4, info: 5 });
  });
});
