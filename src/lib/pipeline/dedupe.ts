/**
 * Duplicate-filing detection (Stage 1 §4, issue Q1).
 *
 * Records are grouped by `id`. A group is `identical` when every member has
 * the same canonical content key (all fields except `filed`) and the same
 * parsed date — i.e. the same filing recorded more than once with different
 * date serializations (the S1081 case: "29/10/2019" vs "2019-10-29").
 *
 * Identical groups collapse to one logical filing whose canonical record is
 * the ISO-dated one; the collapsed records remain reachable via the group and
 * the normalized filing's `duplicates` refs, so nothing disappears from audit.
 * Non-identical same-id groups are NOT collapsed — every record stays a
 * separate filing and the group is surfaced for review.
 */

export interface DuplicateGroup {
  id: string;
  /** recordIndex of the canonical (kept) record, indexing the original JSON array. */
  canonicalIndex: number;
  /** recordIndices of collapsed duplicates (identical groups only). */
  duplicateIndices: number[];
  /** True when all members are the same filing modulo date serialization. */
  identical: boolean;
}

export interface DedupeCandidate {
  recordIndex: number;
  id: string;
  /** Parsed ISO date; null when the record's date could not be parsed. */
  dateIso: string | null;
  /** True when `filed` was already ISO in the source (preferred for provenance). */
  isIsoSource: boolean;
  /** Stable content key over all fields except `filed`. */
  contentKey: string;
}

/** Deterministic JSON stringify with sorted object keys. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const entries = Object.keys(obj)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(obj[k])}`)
      .join(',');
    return `{${entries}}`;
  }
  return JSON.stringify(value);
}

/** Content identity of a raw filing: everything except the `filed` string. */
export function canonicalFilingKey(filing: Record<string, unknown>): string {
  const rest = { ...filing };
  delete rest.filed;
  return stableStringify(rest);
}

export function findDuplicateGroups(candidates: DedupeCandidate[]): DuplicateGroup[] {
  const byId = new Map<string, DedupeCandidate[]>();
  for (const c of candidates) {
    const list = byId.get(c.id) ?? [];
    list.push(c);
    byId.set(c.id, list);
  }

  const groups: DuplicateGroup[] = [];
  for (const [id, members] of byId) {
    if (members.length < 2) continue;
    const sorted = [...members].sort((a, b) => a.recordIndex - b.recordIndex);
    const keys = new Set(sorted.map((m) => m.contentKey));
    const dates = new Set(sorted.map((m) => m.dateIso));
    const identical = keys.size === 1 && dates.size === 1;

    // Canonical: prefer an ISO-dated record (cleanest provenance), else earliest index.
    const withDates = sorted.filter((m) => m.dateIso !== null);
    const pool = withDates.length > 0 ? withDates : sorted;
    const canonical = pool.find((m) => m.isIsoSource) ?? pool[0];

    groups.push({
      id,
      canonicalIndex: canonical.recordIndex,
      duplicateIndices: identical
        ? sorted.filter((m) => m !== canonical).map((m) => m.recordIndex)
        : [],
      identical,
    });
  }
  return groups.sort((a, b) => a.canonicalIndex - b.canonicalIndex);
}
