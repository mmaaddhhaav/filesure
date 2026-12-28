import { describe, expect, it } from 'vitest';
import { resolveRevisions } from './revisions';

describe('resolveRevisions', () => {
  it('marks the later-filed S1171 (Revised) as authoritative over S1166 for FY 2021-22', () => {
    const out = resolveRevisions([
      { id: 'S1166', recordIndex: 12, fyLabel: '2021-22', filedIso: '2022-10-27', isRevisedNote: false },
      { id: 'S1171', recordIndex: 13, fyLabel: '2021-22', filedIso: '2022-12-15', isRevisedNote: true },
    ]);
    expect(out.pairs).toEqual([{ fyLabel: '2021-22', originalId: 'S1166', revisedId: 'S1171' }]);
    expect(out.supersededBy.get('S1166')).toBe('S1171');
    expect(out.supersedes.get('S1171')).toBe('S1166');
    expect(out.supersededBy.get('S1171')).toBeUndefined();
    expect(out.supersedes.get('S1166')).toBeUndefined();
  });

  it('leaves single-filing years untouched', () => {
    const out = resolveRevisions([
      { id: 'S1204', recordIndex: 0, fyLabel: '2022-23', filedIso: '2023-10-29', isRevisedNote: false },
    ]);
    expect(out.pairs).toEqual([]);
    expect(out.supersededBy.size).toBe(0);
  });

  it('breaks same-date ties deterministically: the Revised note wins, then source order', () => {
    const out = resolveRevisions([
      { id: 'A', recordIndex: 0, fyLabel: '2020-21', filedIso: '2021-10-30', isRevisedNote: true },
      { id: 'B', recordIndex: 1, fyLabel: '2020-21', filedIso: '2021-10-30', isRevisedNote: false },
    ]);
    expect(out.pairs).toEqual([{ fyLabel: '2020-21', originalId: 'B', revisedId: 'A' }]);
    expect(out.supersededBy.get('B')).toBe('A');
  });
});
