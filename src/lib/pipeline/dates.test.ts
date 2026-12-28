import { describe, expect, it } from 'vitest';
import { findMissingFyStartYears, fyOfDate, parseFilingDate, parseFyLabel } from './dates';

describe('parseFilingDate', () => {
  it('passes ISO dates through unchanged', () => {
    const d = parseFilingDate('2019-10-29');
    expect(d).not.toBeNull();
    expect(d!.iso).toBe('2019-10-29');
    expect(d!.format).toBe('iso');
    expect(d!.ambiguous).toBe(false);
    expect(d!.date.toISOString()).toBe('2019-10-29T00:00:00.000Z');
    expect(d!.original).toBe('2019-10-29');
  });

  it('parses DD/MM/YYYY day-first — the S1081 "29/10/2019" case', () => {
    const d = parseFilingDate('29/10/2019')!;
    expect(d.iso).toBe('2019-10-29');
    expect(d.format).toBe('dd/mm/yyyy');
    expect(d.ambiguous).toBe(false); // 29 cannot be a month → unambiguous
    expect(d.original).toBe('29/10/2019');
  });

  it('flags ambiguous day-first values instead of silently choosing', () => {
    const d = parseFilingDate('05/03/2020')!;
    expect(d.iso).toBe('2020-03-05'); // Indian day-first convention
    expect(d.ambiguous).toBe(true);
  });

  it('rejects impossible dates instead of reinterpreting them', () => {
    expect(parseFilingDate('13/13/2020')).toBeNull(); // month 13 is not a swap candidate
    expect(parseFilingDate('2019-02-30')).toBeNull(); // 30 February
    expect(parseFilingDate('2020-13-01')).toBeNull(); // month 13
    expect(parseFilingDate('30/02/2020')).toBeNull(); // 30 February
    expect(parseFilingDate('31/04/2020')).toBeNull(); // April has 30 days
    expect(parseFilingDate('not a date')).toBeNull();
    expect(parseFilingDate('')).toBeNull();
  });
});

describe('parseFyLabel', () => {
  it('parses Indian FY labels (1 April – 31 March)', () => {
    const fy = parseFyLabel('2016-17')!;
    expect(fy.startYear).toBe(2016);
    expect(fy.endYear).toBe(2017);
    expect(fy.start.toISOString()).toBe('2016-04-01T00:00:00.000Z');
    expect(fy.end.toISOString()).toBe('2017-03-31T00:00:00.000Z');
    expect(fy.label).toBe('2016-17');
  });

  it('rejects non-consecutive or malformed labels', () => {
    expect(parseFyLabel('2016-18')).toBeNull();
    expect(parseFyLabel('2016-1')).toBeNull();
    expect(parseFyLabel('201617')).toBeNull();
    expect(parseFyLabel('')).toBeNull();
  });
});

describe('fyOfDate', () => {
  it('maps dates onto the April–March financial year', () => {
    expect(fyOfDate(new Date('2016-04-01T00:00:00Z')).label).toBe('2016-17');
    expect(fyOfDate(new Date('2017-03-31T00:00:00Z')).label).toBe('2016-17');
    expect(fyOfDate(new Date('2021-01-12T00:00:00Z')).label).toBe('2020-21');
    expect(fyOfDate(new Date('2020-12-02T00:00:00Z')).label).toBe('2020-21');
  });
});

describe('findMissingFyStartYears', () => {
  it('finds FY 2020-21 as the gap in the dataset coverage', () => {
    expect(findMissingFyStartYears([2016, 2017, 2018, 2019, 2021, 2022, 2023, 2024])).toEqual([2020]);
  });

  it('returns empty for contiguous coverage and for empty input', () => {
    expect(findMissingFyStartYears([2016, 2017])).toEqual([]);
    expect(findMissingFyStartYears([])).toEqual([]);
  });
});
