import { describe, expect, it } from 'vitest';
import { RawDatasetEnvelopeSchema, RawFilingSchema } from './validate';
import rawDataset from '../../data/filings.json';

describe('raw dataset validation', () => {
  it('accepts the shipped dataset verbatim — all 19 records validate', () => {
    const envelope = RawDatasetEnvelopeSchema.parse(rawDataset);
    expect(envelope.company).toBe('Tarangini Packaging Private Limited');
    expect(envelope.note).toBe('This company and every figure are made up.');
    expect(envelope.filings).toHaveLength(19);
    const parsed = envelope.filings.map((f) => RawFilingSchema.safeParse(f));
    expect(parsed.every((p) => p.success)).toBe(true);
  });

  it('rejects an Accounts record with a missing unit — never defaults to rupees', () => {
    const bad = {
      id: 'X1',
      form: 'Accounts',
      filed: '2020-10-30',
      financial_year: '2019-20',
      revenue: 10,
      profit: 1,
    };
    const result = RawFilingSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });

  it('rejects unknown filing forms', () => {
    const bad = { id: 'X2', form: 'Merger', filed: '2020-10-30', financial_year: null };
    expect(RawFilingSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects type-corrupted numbers (revenue as string)', () => {
    const bad = {
      id: 'X3',
      form: 'Accounts',
      filed: '2020-10-30',
      financial_year: '2019-20',
      unit: 'lakhs',
      revenue: '96.4',
      profit: 1,
    };
    expect(RawFilingSchema.safeParse(bad).success).toBe(false);
  });

  it('rejects a broken envelope loudly instead of proceeding', () => {
    expect(RawDatasetEnvelopeSchema.safeParse({ company: 'no filings key' }).success).toBe(false);
  });
});
