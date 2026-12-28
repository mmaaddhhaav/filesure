import { describe, expect, it } from 'vitest';
import { canonicalFilingKey, findDuplicateGroups } from './dedupe';
import type { DedupeCandidate } from './dedupe';

const base = {
  id: 'S1081',
  form: 'Accounts',
  financial_year: '2018-19',
  unit: 'lakhs',
  revenue: 214.7,
  profit: 18.2,
};

function candidate(
  recordIndex: number,
  filed: string,
  isIsoSource: boolean,
  parsedIso: string,
  overrides: Record<string, unknown> = {},
): DedupeCandidate {
  const record = { ...base, filed, ...overrides };
  return {
    recordIndex,
    id: record.id,
    dateIso: parsedIso,
    isIsoSource,
    contentKey: canonicalFilingKey(record),
  };
}

describe('canonicalFilingKey', () => {
  it('excludes the filed string — the only field that differs across the S1081 pair', () => {
    const a = canonicalFilingKey({ ...base, filed: '29/10/2019' });
    const b = canonicalFilingKey({ ...base, filed: '2019-10-29' });
    expect(a).toBe(b);
  });

  it('distinguishes records with different financial content', () => {
    const a = canonicalFilingKey({ ...base, filed: '2019-10-29' });
    const b = canonicalFilingKey({ ...base, filed: '2019-10-29', revenue: 999.9 });
    expect(a).not.toBe(b);
  });
});

describe('findDuplicateGroups', () => {
  it('collapses the S1081 duplicate pair (identical content, different date serialization)', () => {
    const groups = findDuplicateGroups([
      candidate(6, '29/10/2019', false, '2019-10-29'),
      candidate(7, '2019-10-29', true, '2019-10-29'),
    ]);
    expect(groups).toHaveLength(1);
    const group = groups[0];
    expect(group.id).toBe('S1081');
    expect(group.identical).toBe(true);
    expect(group.canonicalIndex).toBe(7); // ISO-dated record wins provenance
    expect(group.duplicateIndices).toEqual([6]);
  });

  it('keeps same-id records with differing content as separate filings', () => {
    const groups = findDuplicateGroups([
      candidate(0, '2019-10-29', true, '2019-10-29'),
      candidate(1, '15/11/2019', false, '2019-11-15', { revenue: 999.9 }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].identical).toBe(false);
    expect(groups[0].duplicateIndices).toEqual([]); // nothing collapsed
  });

  it('ignores unique ids', () => {
    const groups = findDuplicateGroups([
      candidate(0, '2019-10-29', true, '2019-10-29', { id: 'A' }),
      candidate(1, '2019-10-29', true, '2019-10-29', { id: 'B' }),
    ]);
    expect(groups).toHaveLength(0);
  });
});
