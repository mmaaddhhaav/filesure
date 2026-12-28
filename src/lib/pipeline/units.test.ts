import { describe, expect, it } from 'vitest';
import { UNIT_MULTIPLIER, toMoney } from './units';

describe('toMoney', () => {
  it('converts rupees as-is', () => {
    expect(toMoney(1_840_000, 'rupees').inr).toBe(1_840_000);
    expect(toMoney(-310_000, 'rupees').inr).toBe(-310_000);
  });

  it('converts lakhs (S1042, S1266)', () => {
    expect(toMoney(96.4, 'lakhs').inr).toBe(9_640_000);
    expect(toMoney(1124.6, 'lakhs').inr).toBe(112_460_000);
  });

  it('converts crores (S1204)', () => {
    expect(toMoney(6.38, 'crores').inr).toBe(63_800_000);
    expect(toMoney(0.54, 'crores').inr).toBe(5_400_000);
  });

  it('neutralizes IEEE-754 float drift — regression for S1042 profit and S1266 revenue', () => {
    // The drift is on 4.1 lakhs (S1042 profit) and 1124.6 lakhs (S1266 revenue):
    // 96.4 * 100_000 happens to land exactly on 9640000.0, but these do not.
    expect(4.1 * 100_000).not.toBe(410_000);
    expect(toMoney(4.1, 'lakhs').inr).toBe(410_000);
    expect(1124.6 * 100_000).not.toBe(112_460_000);
    expect(toMoney(1124.6, 'lakhs').inr).toBe(112_460_000);
  });

  it('keeps the as-filed value and unit for provenance', () => {
    const m = toMoney(96.4, 'lakhs');
    expect(m.asFiled).toBe(96.4);
    expect(m.unit).toBe('lakhs');
    expect(m.inr).toBe(9_640_000);
  });

  it('exposes exact multipliers (1 lakh = 100,000; 1 crore = 10,000,000)', () => {
    expect(UNIT_MULTIPLIER.rupees).toBe(1);
    expect(UNIT_MULTIPLIER.lakhs).toBe(100_000);
    expect(UNIT_MULTIPLIER.crores).toBe(10_000_000);
  });
});
