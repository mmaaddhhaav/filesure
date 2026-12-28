/**
 * Financial unit normalization (Stage 1 §6).
 */

export type Unit = 'rupees' | 'lakhs' | 'crores';

/** 1 lakh = 100,000 rupees; 1 crore = 10,000,000 rupees. */
export const UNIT_MULTIPLIER: Record<Unit, number> = {
  rupees: 1,
  lakhs: 100_000,
  crores: 10_000_000,
};

export interface Money {
  /** The number exactly as filed in the source JSON. */
  asFiled: number;
  /** The unit as declared on the filing. */
  unit: Unit;
  /** Canonical value in integer rupees. */
  inr: number;
}

/**
 * Normalizes a filed amount to integer rupees.
 *
 * Float drift is real and observed in this dataset: `4.1 * 100_000` evaluates
 * to 409999.99999999994 (S1042 profit) and `1124.6 * 100_000` to
 * 112459999.99999999 (S1266 revenue) under IEEE-754. Source amounts are
 * integral rupee values, so rounding to the nearest rupee is exact for any
 * realistic magnitude (|asFiled × multiplier| < 2^53) and neutralizes the
 * drift deterministically.
 *
 * Callers must never default a missing unit to 'rupees' — a filing without a
 * declared unit fails schema validation and surfaces as a ParseIssue instead.
 */
export function toMoney(asFiled: number, unit: Unit): Money {
  return { asFiled, unit, inr: Math.round(asFiled * UNIT_MULTIPLIER[unit]) };
}
