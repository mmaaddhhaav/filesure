import { describe, expect, it } from 'vitest';
import rawDataset from '../../data/filings.json';
import { processFilings } from './index';

const result = processFilings(rawDataset);

const accountsData = (id: string) => {
  const filing = result.filings.find((f) => f.id === id)!;
  if (filing.data.kind !== 'accounts') throw new Error(`${id} is not an accounts filing`);
  return filing.data;
};

describe('processFilings on the shipped dataset', () => {
  it('preserves the source envelope untouched', () => {
    expect(result.source.company).toBe('Tarangini Packaging Private Limited');
    expect(result.source.note).toBe('This company and every figure are made up.');
    expect(result.recordCount).toBe(19);
    expect(result.rawFilings).toHaveLength(19);
    expect(result.parseIssues).toHaveLength(0);
    expect(result.rejected).toHaveLength(0);
  });

  it('collapses 19 raw records into 18 logical filings (the S1081 duplicate)', () => {
    expect(result.filings).toHaveLength(18);
    expect(result.duplicateGroups).toHaveLength(1);
    const group = result.duplicateGroups[0];
    expect(group.id).toBe('S1081');
    expect(group.identical).toBe(true);
    const s1081 = result.filings.find((f) => f.id === 'S1081')!;
    expect(s1081.filed.iso).toBe('2019-10-29');
    expect(s1081.filed.original).toBe('2019-10-29'); // ISO record is canonical
    expect(s1081.duplicates).toEqual([{ recordIndex: 6, filedOriginal: '29/10/2019' }]);
  });

  it('recounts account units: 1 rupees, 8 lakhs, 1 crores across 10 records; 1/7/1 across 9 logical filings', () => {
    const recordCounts = { rupees: 0, lakhs: 0, crores: 0 };
    for (const f of result.rawFilings) if (f.form === 'Accounts') recordCounts[f.unit]++;
    expect(recordCounts).toEqual({ rupees: 1, lakhs: 8, crores: 1 });

    const logical = result.filings.filter((f) => f.data.kind === 'accounts');
    expect(logical).toHaveLength(9);
    const logicalCounts = { rupees: 0, lakhs: 0, crores: 0 };
    for (const f of logical) logicalCounts[accountsData(f.id).revenue.unit]++;
    expect(logicalCounts).toEqual({ rupees: 1, lakhs: 7, crores: 1 });
  });

  it('normalizes mixed units to integer INR without inventing or zero-filling figures', () => {
    expect(accountsData('S1014').revenue).toEqual({ asFiled: 1_840_000, unit: 'rupees', inr: 1_840_000 });
    expect(accountsData('S1014').profit.inr).toBe(-310_000);
    expect(accountsData('S1042').revenue).toEqual({ asFiled: 96.4, unit: 'lakhs', inr: 9_640_000 });
    expect(accountsData('S1042').profit.inr).toBe(410_000);
    expect(accountsData('S1081').revenue.inr).toBe(21_470_000);
    expect(accountsData('S1129').profit.inr).toBe(-2_260_000);
    expect(accountsData('S1204').revenue).toEqual({ asFiled: 6.38, unit: 'crores', inr: 63_800_000 });
    expect(accountsData('S1204').profit.inr).toBe(5_400_000);
    // FY 2023-24 as filed: ₹8.91 lakh — preserved exactly; the anomaly is flagged in Stage 3.
    expect(accountsData('S1239').revenue).toEqual({ asFiled: 8.91, unit: 'lakhs', inr: 891_000 });
    expect(accountsData('S1239').profit.inr).toBe(77_000);
    expect(accountsData('S1266').revenue.inr).toBe(112_460_000);
    expect(accountsData('S1266').profit.inr).toBe(10_230_000);
    expect(accountsData('S1166').revenue.inr).toBe(40_290_000); // original retained
    expect(accountsData('S1171').revenue.inr).toBe(41_290_000); // revised retained
  });

  it('normalizes event filings with rupee fields (capital, allotment, loans)', () => {
    const byId = (id: string) => result.filings.find((f) => f.id === id)!;
    expect(byId('S1001').data).toMatchObject({
      kind: 'incorporation',
      directors: ['Meera Joshi', 'Arvind Rao'],
      capital: { asFiled: 100_000, unit: 'rupees', inr: 100_000 },
    });
    expect(byId('S1077').data).toMatchObject({
      kind: 'shareAllotment',
      shares: 15_000,
      raised: { inr: 4_500_000 },
      impliedPricePerShare: { inr: 300 },
    });
    expect(byId('S1102').data).toMatchObject({ kind: 'loan', direction: 'registered', lender: 'Sample Bank', amount: { inr: 12_000_000 } });
    expect(byId('S1190').data).toMatchObject({ kind: 'loan', direction: 'repaid', lender: 'Sample Bank', amount: { inr: 12_000_000 } });
    expect(byId('S1205').data).toMatchObject({ kind: 'annualReturn', shareholders: 5 });
  });

  it('keeps every monetary value an integer (float-drift guard across the whole dataset)', () => {
    for (const f of result.filings) {
      switch (f.data.kind) {
        case 'accounts':
          expect(Number.isInteger(f.data.revenue.inr)).toBe(true);
          expect(Number.isInteger(f.data.profit.inr)).toBe(true);
          break;
        case 'incorporation':
          expect(Number.isInteger(f.data.capital.inr)).toBe(true);
          break;
        case 'shareAllotment':
          expect(Number.isInteger(f.data.raised.inr)).toBe(true);
          expect(Number.isInteger(f.data.impliedPricePerShare.inr)).toBe(true);
          break;
        case 'loan':
          expect(Number.isInteger(f.data.amount.inr)).toBe(true);
          break;
        default:
          break;
      }
    }
  });

  it('resolves the FY 2021-22 revision: S1171 supersedes S1166, both retained with linkage', () => {
    expect(result.revisions).toEqual([{ fyLabel: '2021-22', originalId: 'S1166', revisedId: 'S1171' }]);
    const s1166 = result.filings.find((f) => f.id === 'S1166')!;
    const s1171 = result.filings.find((f) => f.id === 'S1171')!;
    expect(s1166.supersededBy).toBe('S1171');
    expect(s1166.supersedes).toBeNull();
    expect(s1171.supersedes).toBe('S1166');
    expect(s1171.supersededBy).toBeNull();
    expect(s1171.data.kind === 'accounts' ? s1171.data.note : undefined).toBe('Revised');
  });

  it('sorts filings by filed date (source array order is not chronological)', () => {
    const dates = result.filings.map((f) => f.filed.date.getTime());
    for (let i = 1; i < dates.length; i++) expect(dates[i - 1]).toBeLessThanOrEqual(dates[i]);
    expect(result.filings[0].id).toBe('S1001'); // 2016-07-11, incorporation
    expect(result.filings.at(-1)!.id).toBe('S1266'); // 2025-10-30
    // S1190 (repaid, filed 2019-06-30) precedes S1102 (registered, 2020-01-20) in the timeline.
    const repaidIdx = result.filings.findIndex((f) => f.id === 'S1190');
    const registeredIdx = result.filings.findIndex((f) => f.id === 'S1102');
    expect(repaidIdx).toBeLessThan(registeredIdx);
  });

  it('keeps event filings with null financial year and stable same-day ordering', () => {
    const directorEvents = result.filings.filter((f) => f.data.kind === 'director');
    expect(directorEvents.map((f) => f.id)).toEqual(['S1130', 'S1131']); // left, then joined, same day
    for (const f of directorEvents) expect(f.financialYear).toBeNull();
  });

  it('is traceable: every logical filing and collapsed duplicate points back to its source record', () => {
    for (const f of result.filings) {
      expect(rawDataset.filings[f.recordIndex].id).toBe(f.id);
      for (const dup of f.duplicates) {
        expect(rawDataset.filings[dup.recordIndex].id).toBe(f.id);
      }
    }
  });

  it('never mutates the source JSON (pipeline is pure and the input stays verbatim)', () => {
    const snapshot = JSON.stringify(rawDataset);
    processFilings(rawDataset);
    expect(JSON.stringify(rawDataset)).toBe(snapshot);
  });

  it('does not freeze the original source records — derived layers only', () => {
    const r = processFilings(rawDataset);
    expect(Object.isFrozen(r.sourceRecords)).toBe(false);
    expect(Object.isFrozen(r.sourceRecords[0])).toBe(false);
    const firstSource = r.sourceRecords[0] as Record<string, unknown>;
    expect(Object.isFrozen(firstSource.directors)).toBe(false);
    // The imported dataset object itself stays untouched and unfrozen.
    expect(Object.isFrozen(rawDataset)).toBe(false);
    expect(Object.isFrozen(rawDataset.filings)).toBe(false);
    // Derived layers ARE frozen for immutability downstream.
    expect(Object.isFrozen(r.filings)).toBe(true);
    expect(Object.isFrozen(r.rawFilings)).toBe(true);
  });

  it('preserves unknown fields on source records (Zod must not strip them)', () => {
    const modified = JSON.parse(JSON.stringify(rawDataset));
    (modified.filings[1] as Record<string, unknown>).audit_note = 'extra field';
    const r = processFilings(modified);
    expect((r.sourceRecords[1] as Record<string, unknown>).audit_note).toBe('extra field');
    expect(r.parseIssues).toHaveLength(0); // unknown fields do not break validation
  });

  it('treats same-id records differing only in unknown fields as distinct filings', () => {
    const modified = JSON.parse(JSON.stringify(rawDataset));
    (modified.filings[6] as Record<string, unknown>).custom_ref = 'A1';
    const r = processFilings(modified);
    expect(r.duplicateGroups[0].identical).toBe(false);
    expect(r.filings).toHaveLength(19); // nothing collapsed
  });

  it('keeps parse-layer errors conceptually separate from business-quality findings', () => {
    // The pipeline's parseIssues array is exclusively structural (schema/date/FY
    // label); business findings are produced by the intelligence layer and are
    // non-empty even when there are zero parse errors.
    expect(result.parseIssues.every((i) => ['schema', 'date', 'fy-label'].includes(i.kind))).toBe(true);
    expect(result.parseIssues).toHaveLength(0);
  });
});
