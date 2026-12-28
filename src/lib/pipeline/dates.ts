/**
 * Date and financial-year normalization (Stage 1 §5).
 *
 * Accepted source formats: ISO `YYYY-MM-DD` (18 of 19 records) and
 * `DD/MM/YYYY` (1 of 19 — S1081). Indian convention is day-first; a value like
 * `29/10/2019` is unambiguous because 29 cannot be a month. Ambiguous values
 * (both day and month ≤ 12) are parsed day-first and flagged — never silently
 * swapped. Impossible dates (month > 12, 30 February) are rejected, and the
 * pipeline raises an issue rather than reordering digits to force a parse.
 *
 * All dates are anchored to UTC midnight so ordering is deterministic
 * regardless of the runtime timezone.
 */

export type DateFormat = 'iso' | 'dd/mm/yyyy';

export interface FilingDate {
  /** The original string exactly as it appears in the source JSON. */
  original: string;
  /** Canonical ISO-8601 calendar date (YYYY-MM-DD). */
  iso: string;
  format: DateFormat;
  /** True when DD/MM/YYYY could also be read as MM/DD/YYYY (day ≤ 12 and month ≤ 12). */
  ambiguous: boolean;
  /** UTC-anchored Date — safe for ordering. */
  date: Date;
}

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

function utcDate(year: number, month: number, day: number): Date | null {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day ? d : null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function parseFilingDate(s: string): FilingDate | null {
  const iso = ISO_RE.exec(s);
  if (iso) {
    const date = utcDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    return date ? { original: s, iso: s, format: 'iso', ambiguous: false, date } : null;
  }
  const dmy = DMY_RE.exec(s);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const date = utcDate(year, month, day);
    if (!date) return null;
    return {
      original: s,
      iso: `${year}-${pad2(month)}-${pad2(day)}`,
      format: 'dd/mm/yyyy',
      ambiguous: day <= 12 && month <= 12,
      date,
    };
  }
  return null;
}

export interface FiscalYear {
  /** Canonical label, e.g. "2016-17". */
  label: string;
  startYear: number;
  endYear: number;
  /** 1 April of the start year (UTC). */
  start: Date;
  /** 31 March of the end year (UTC). */
  end: Date;
}

/**
 * Indian financial year: 1 April – 31 March. Label format "2016-17"; the
 * two-digit suffix must equal (startYear + 1) % 100, which rejects
 * non-consecutive labels like "2016-18".
 */
export function parseFyLabel(label: string): FiscalYear | null {
  const m = /^(\d{4})-(\d{2})$/.exec(label);
  if (!m) return null;
  const startYear = Number(m[1]);
  if (Number(m[2]) !== (startYear + 1) % 100) return null;
  const endYear = startYear + 1;
  const start = utcDate(startYear, 4, 1);
  const end = utcDate(endYear, 3, 31);
  if (!start || !end) return null;
  return { label: `${startYear}-${pad2(endYear % 100)}`, startYear, endYear, start, end };
}

/** The financial year a date falls into (April–March convention). */
export function fyOfDate(d: Date): FiscalYear {
  const year = d.getUTCFullYear();
  const startYear = d.getUTCMonth() + 1 >= 4 ? year : year - 1;
  return parseFyLabel(`${startYear}-${pad2((startYear + 1) % 100)}`)!;
}

/** Start-years missing between the min and max of `present` (gap detection, Stage 1 §8). */
export function findMissingFyStartYears(present: number[]): number[] {
  if (present.length === 0) return [];
  const set = new Set(present);
  const missing: number[] = [];
  for (let y = Math.min(...present); y <= Math.max(...present); y++) {
    if (!set.has(y)) missing.push(y);
  }
  return missing;
}
