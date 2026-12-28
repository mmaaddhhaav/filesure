/**
 * Pipeline entry point (Stages 2–3 scope).
 *
 * Deterministic and pure: same source JSON in, same ProcessResult out.
 * Stages: schema validation → date/FY normalization → unit normalization →
 * duplicate resolution → revision resolution.
 *
 * Two guarantees worth highlighting:
 * 1. `sourceRecords` holds the ORIGINAL record objects exactly as they arrived
 *    (including any fields outside the schema). Zod-parsed copies are used for
 *    typing and computation only — the audit trail is never the parsed copy.
 * 2. `parseIssues` (structural/parse layer) is separate from the business-level
 *    `QualityIssue[]` produced by the intelligence layer: zero parsing errors
 *    does NOT mean zero data inconsistencies.
 */
import { RawDatasetEnvelopeSchema, RawFilingSchema } from './validate';
import type { RawFiling } from './validate';
import { parseFilingDate, parseFyLabel } from './dates';
import type { FilingDate, FiscalYear } from './dates';
import { toMoney } from './units';
import { canonicalFilingKey, findDuplicateGroups } from './dedupe';
import type { DedupeCandidate, DuplicateGroup } from './dedupe';
import { resolveRevisions } from './revisions';
import type { RevisionCandidate } from './revisions';
import type {
  NormalizedFiling,
  NormalizedFilingData,
  ParseIssue,
  ProcessResult,
  RejectedRecord,
} from '../types';

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) freezeDeep(v);
  }
  return value;
}

/**
 * Freezes every DERIVED layer of the result — and deliberately nothing else.
 * The original source records (and any rejected raw values) are left unfrozen
 * and unmutated: they are preserved exactly as received, and all processing
 * works on separate Zod-parsed copies.
 */
function freezeDerivedLayers(result: ProcessResult): void {
  Object.freeze(result);
  freezeDeep(result.source);
  freezeDeep(result.rawFilings); // schema-typed parsed copies — safe to freeze
  Object.freeze(result.rejected);
  for (const rec of result.rejected) Object.freeze(rec); // wrapper only; rec.value untouched
  freezeDeep(result.filings);
  Object.freeze(result.parseIssues);
  Object.freeze(result.duplicateGroups);
  Object.freeze(result.revisions);
}

function normalizeData(filing: RawFiling): NormalizedFilingData {
  switch (filing.form) {
    case 'Incorporation':
      return {
        kind: 'incorporation',
        directors: [...filing.directors],
        capital: toMoney(filing.capital_inr, 'rupees'),
      };
    case 'Accounts':
      return {
        kind: 'accounts',
        revenue: toMoney(filing.revenue, filing.unit),
        profit: toMoney(filing.profit, filing.unit),
        ...(filing.note !== undefined ? { note: filing.note } : {}),
      };
    case 'Annual return':
      return { kind: 'annualReturn', shareholders: filing.shareholders };
    case 'Share allotment':
      return {
        kind: 'shareAllotment',
        shares: filing.shares,
        raised: toMoney(filing.raised_inr, 'rupees'),
        // Derived from filed figures only (S1077: 4,500,000 / 15,000 = ₹300).
        impliedPricePerShare: toMoney(filing.raised_inr / filing.shares, 'rupees'),
      };
    case 'Loan registered':
      return { kind: 'loan', direction: 'registered', lender: filing.lender, amount: toMoney(filing.amount_inr, 'rupees') };
    case 'Loan repaid':
      return { kind: 'loan', direction: 'repaid', lender: filing.lender, amount: toMoney(filing.amount_inr, 'rupees') };
    case 'Director joined':
      return { kind: 'director', direction: 'joined', name: filing.name };
    case 'Director left':
      return { kind: 'director', direction: 'left', name: filing.name };
  }
}

export function processFilings(input: unknown): ProcessResult {
  const envelope = RawDatasetEnvelopeSchema.safeParse(input);
  if (!envelope.success) {
    const detail = envelope.error.issues
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    throw new Error(`Source envelope invalid — refusing to process: ${detail}`);
  }
  const { note, company, filings: sourceRecords } = envelope.data;

  // 1. Per-record schema validation. Failures are preserved, not discarded.
  //    `sourceRecords` (the original objects) are kept verbatim for audit;
  //    `rawFilings` are the schema-typed parsed copies used for computation.
  const parseIssues: ParseIssue[] = [];
  const rejected: RejectedRecord[] = [];
  const rawFilings: RawFiling[] = [];
  const validated: { recordIndex: number; filing: RawFiling; original: unknown }[] = [];

  sourceRecords.forEach((value, recordIndex) => {
    const result = RawFilingSchema.safeParse(value);
    if (result.success) {
      rawFilings.push(result.data);
      validated.push({ recordIndex, filing: result.data, original: value });
      return;
    }
    const first = result.error.issues[0];
    const id =
      value !== null &&
      typeof value === 'object' &&
      'id' in value &&
      typeof (value as { id: unknown }).id === 'string'
        ? (value as { id: string }).id
        : null;
    const issue: ParseIssue = {
      kind: 'schema',
      recordIndex,
      filingId: id,
      field: first.path.join('.') || 'record',
      message: first.message,
    };
    parseIssues.push(issue);
    rejected.push({ recordIndex, value, issue });
  });

  // 2. Date + financial-year normalization. Unparseable dates exclude a record
  //    from the logical layer (it cannot be ordered) but raise an issue; a
  //    malformed FY label keeps the filing with financialYear = null + issue.
  interface Prepared {
    recordIndex: number;
    filing: RawFiling;
    original: unknown;
    filed: FilingDate;
    financialYear: FiscalYear | null;
  }
  const prepared: Prepared[] = [];
  for (const { recordIndex, filing, original } of validated) {
    const filed = parseFilingDate(filing.filed);
    if (!filed) {
      parseIssues.push({
        kind: 'date',
        recordIndex,
        filingId: filing.id,
        field: 'filed',
        message: `Unparseable filing date "${filing.filed}"`,
      });
      continue;
    }
    let financialYear: FiscalYear | null = null;
    if (filing.financial_year !== null) {
      financialYear = parseFyLabel(filing.financial_year);
      if (!financialYear) {
        parseIssues.push({
          kind: 'fy-label',
          recordIndex,
          filingId: filing.id,
          field: 'financial_year',
          message: `Malformed financial year label "${filing.financial_year}"`,
        });
      }
    }
    prepared.push({ recordIndex, filing, original, filed, financialYear });
  }

  // 3. Normalize into logical filings (unit conversion happens per form).
  const normalizedAll: NormalizedFiling[] = prepared.map(({ recordIndex, filing, filed, financialYear }) => ({
    recordIndex,
    id: filing.id,
    form: filing.form,
    filed,
    financialYear,
    data: normalizeData(filing),
    duplicates: [],
    supersedes: null,
    supersededBy: null,
  }));

  // 4. Duplicate resolution (Q1): collapse identical groups, keep the rest.
  //    Content identity is computed over the ORIGINAL records, so unknown
  //    fields participate in duplicate detection.
  const dedupeCandidates: DedupeCandidate[] = prepared.map(({ recordIndex, filing, original, filed }) => ({
    recordIndex,
    id: filing.id,
    dateIso: filed.iso,
    isIsoSource: filed.format === 'iso',
    contentKey: canonicalFilingKey(original as Record<string, unknown>),
  }));
  const duplicateGroups: DuplicateGroup[] = findDuplicateGroups(dedupeCandidates);
  const collapsedIndices = new Set(duplicateGroups.flatMap((g) => g.duplicateIndices));
  const filings = normalizedAll.filter((f) => !collapsedIndices.has(f.recordIndex));
  for (const group of duplicateGroups) {
    const canonical = filings.find((f) => f.recordIndex === group.canonicalIndex);
    if (!canonical) continue;
    canonical.duplicates = group.duplicateIndices.map((i) => {
      const source = prepared.find((p) => p.recordIndex === i)!;
      return { recordIndex: i, filedOriginal: source.filing.filed };
    });
  }

  // Deterministic order for everything downstream: filed date, then source order.
  filings.sort((a, b) => a.filed.date.getTime() - b.filed.date.getTime() || a.recordIndex - b.recordIndex);

  // 5. Revision resolution (Q4): accounts filings grouped by financial year.
  const revisionCandidates: RevisionCandidate[] = filings
    .filter((f) => f.data.kind === 'accounts' && f.financialYear !== null)
    .map((f) => ({
      id: f.id,
      recordIndex: f.recordIndex,
      fyLabel: f.financialYear!.label,
      filedIso: f.filed.iso,
      isRevisedNote: f.data.kind === 'accounts' && f.data.note === 'Revised',
    }));
  const revision = resolveRevisions(revisionCandidates);
  for (const f of filings) {
    f.supersedes = revision.supersedes.get(f.id) ?? null;
    f.supersededBy = revision.supersededBy.get(f.id) ?? null;
  }

  const result: ProcessResult = {
    source: { note, company },
    // Original record objects, verbatim (unknown fields intact) — never frozen,
    // never mutated; the audit trail is exactly what the source provided.
    sourceRecords,
    // Schema-typed parsed copies (unknown fields stripped). For computation.
    rawFilings,
    rejected,
    filings,
    // Parse layer only. Business-level quality findings live in the
    // intelligence layer (intel/issues), NOT here.
    parseIssues,
    duplicateGroups,
    revisions: revision.pairs,
    recordCount: sourceRecords.length,
  };
  freezeDerivedLayers(result);
  return result;
}
