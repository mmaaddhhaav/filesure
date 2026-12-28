import type { FilingDate, FiscalYear } from './pipeline/dates';
import type { Money } from './pipeline/units';
import type { RawFiling } from './pipeline/validate';
import type { DuplicateGroup } from './pipeline/dedupe';
import type { RevisionPair } from './pipeline/revisions';

export type FilingForm = RawFiling['form'];

/** Discriminated payload per filing form, with dates and money normalized. */
export type NormalizedFilingData =
  | { kind: 'incorporation'; directors: readonly string[]; capital: Money }
  | { kind: 'accounts'; revenue: Money; profit: Money; note?: string }
  | { kind: 'annualReturn'; shareholders: number }
  | { kind: 'shareAllotment'; shares: number; raised: Money; impliedPricePerShare: Money }
  | { kind: 'loan'; direction: 'registered' | 'repaid'; lender: string; amount: Money }
  | { kind: 'director'; direction: 'joined' | 'left'; name: string };

export interface NormalizedFiling {
  /** Index of the canonical source record in the original JSON array. */
  recordIndex: number;
  id: string;
  form: FilingForm;
  filed: FilingDate;
  financialYear: FiscalYear | null;
  data: NormalizedFilingData;
  /** Raw records collapsed into this filing by duplicate detection (Q1). */
  duplicates: readonly { recordIndex: number; filedOriginal: string }[];
  /** Revision linkage (Q4): set on the revised record — the id it replaces. */
  supersedes: string | null;
  /** Revision linkage (Q4): set on the superseded record — the id that replaced it. */
  supersededBy: string | null;
}

export type ParseIssueKind = 'schema' | 'date' | 'fy-label';

export interface ParseIssue {
  kind: ParseIssueKind;
  /** Index into the original filings array. */
  recordIndex: number;
  filingId: string | null;
  field: string;
  message: string;
}

export interface RejectedRecord {
  recordIndex: number;
  /** The record exactly as it appeared in the source — preserved, never discarded. */
  value: unknown;
  issue: ParseIssue;
}

/** Deterministic, pure result of the Stage 2 data pipeline. */
export interface ProcessResult {
  source: { note: string; company: string };
  /** Original record objects exactly as they arrived — unknown fields intact. */
  sourceRecords: readonly unknown[];
  /** Schema-typed parsed copies (unknown fields stripped); for computation only. */
  rawFilings: readonly RawFiling[];
  rejected: readonly RejectedRecord[];
  /** Logical filings: date-normalized, money-normalized, deduped, revision-linked. */
  filings: readonly NormalizedFiling[];
  parseIssues: readonly ParseIssue[];
  duplicateGroups: readonly DuplicateGroup[];
  revisions: readonly RevisionPair[];
  /** Length of the original filings array (raw records, valid or not). */
  recordCount: number;
}
