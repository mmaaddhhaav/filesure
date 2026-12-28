import { z } from 'zod';

/**
 * Schemas for the raw JSON source (Stage 1 §11 model, raw layer).
 *
 * The verbatim filings.json is the source of truth; these schemas define what
 * we accept at the boundary. Records that fail validation are never silently
 * discarded — the pipeline collects them as ParseIssues with the original
 * value preserved, so the Filing Explorer can always show every source record.
 */

const filingCore = {
  id: z.string().min(1),
  filed: z.string().min(1),
  financial_year: z.string().nullable(),
} as const;

export const RawFilingSchema = z.discriminatedUnion('form', [
  z.object({
    ...filingCore,
    form: z.literal('Incorporation'),
    directors: z.array(z.string().min(1)).min(1),
    capital_inr: z.number(),
  }),
  z.object({
    ...filingCore,
    form: z.literal('Accounts'),
    // A missing or unknown unit must never default to 'rupees' (Stage 1 §6).
    unit: z.enum(['rupees', 'lakhs', 'crores']),
    revenue: z.number(),
    profit: z.number(),
    note: z.string().optional(),
  }),
  z.object({ ...filingCore, form: z.literal('Annual return'), shareholders: z.number().int() }),
  z.object({
    ...filingCore,
    form: z.literal('Share allotment'),
    shares: z.number().int().positive(),
    raised_inr: z.number(),
  }),
  z.object({ ...filingCore, form: z.literal('Loan registered'), lender: z.string().min(1), amount_inr: z.number() }),
  z.object({ ...filingCore, form: z.literal('Loan repaid'), lender: z.string().min(1), amount_inr: z.number() }),
  z.object({ ...filingCore, form: z.literal('Director joined'), name: z.string().min(1) }),
  z.object({ ...filingCore, form: z.literal('Director left'), name: z.string().min(1) }),
]);

/** Envelope check happens before per-filing validation so we can fail fast and loudly. */
export const RawDatasetEnvelopeSchema = z.object({
  note: z.string(),
  company: z.string(),
  filings: z.array(z.unknown()),
});

export type RawFiling = z.infer<typeof RawFilingSchema>;
