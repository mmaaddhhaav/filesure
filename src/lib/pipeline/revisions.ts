/**
 * Revised-accounts resolution (Stage 1 §7, issue Q4).
 *
 * Accounts filings sharing a financial year form a revision chain. The
 * authoritative record for headline analytics is the latest filed; a
 * `note: "Revised"` breaks date ties; source order is the final deterministic
 * tiebreak. Superseded filings are never discarded — they stay linked through
 * the returned maps so the Filing Explorer can show "revised by S1171".
 */

export interface RevisionCandidate {
  id: string;
  recordIndex: number;
  fyLabel: string;
  filedIso: string;
  isRevisedNote: boolean;
}

export interface RevisionPair {
  fyLabel: string;
  originalId: string;
  revisedId: string;
}

export interface RevisionOutcome {
  pairs: RevisionPair[];
  /** filingId → the id of the record this revision replaces. */
  supersedes: Map<string, string>;
  /** filingId → the id of the revision that replaced this record. */
  supersededBy: Map<string, string>;
}

export function resolveRevisions(candidates: RevisionCandidate[]): RevisionOutcome {
  const byFy = new Map<string, RevisionCandidate[]>();
  for (const c of candidates) {
    const list = byFy.get(c.fyLabel) ?? [];
    list.push(c);
    byFy.set(c.fyLabel, list);
  }

  const pairs: RevisionPair[] = [];
  const supersedes = new Map<string, string>();
  const supersededBy = new Map<string, string>();

  for (const [fyLabel, members] of byFy) {
    if (members.length < 2) continue;
    const ordered = [...members].sort(
      (a, b) =>
        a.filedIso.localeCompare(b.filedIso) ||
        Number(a.isRevisedNote) - Number(b.isRevisedNote) ||
        a.recordIndex - b.recordIndex,
    );
    // Walk the chain: each earlier record is superseded by its successor.
    for (let i = 0; i < ordered.length - 1; i++) {
      pairs.push({ fyLabel, originalId: ordered[i].id, revisedId: ordered[i + 1].id });
      supersedes.set(ordered[i + 1].id, ordered[i].id);
      supersededBy.set(ordered[i].id, ordered[i + 1].id);
    }
  }

  return { pairs, supersedes, supersededBy };
}
