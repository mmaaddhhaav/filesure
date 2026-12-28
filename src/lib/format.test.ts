import { describe, expect, it } from 'vitest';
import {
  formatDateIso,
  formatAxisMoney,
  formatIndianNumber,
  formatMoneyCompact,
  formatMoneyFull,
  formatPct,
  shortFy,
} from './format';
import { toMoney } from './pipeline/units';

describe('formatIndianNumber', () => {
  it('groups digits the Indian way', () => {
    expect(formatIndianNumber(112_460_000)).toBe('11,24,60,000');
    expect(formatIndianNumber(1_840_000)).toBe('18,40,000');
    expect(formatIndianNumber(891_000)).toBe('8,91,000');
    expect(formatIndianNumber(100_000)).toBe('1,00,000');
    expect(formatIndianNumber(777)).toBe('777');
  });
});

describe('formatMoneyFull', () => {
  it('renders exact rupee amounts with sign and grouping', () => {
    expect(formatMoneyFull(toMoney(1124.6, 'lakhs'))).toBe('₹11,24,60,000');
    expect(formatMoneyFull(toMoney(-310_000, 'rupees'))).toBe('−₹3,10,000');
    expect(formatMoneyFull(null)).toBe('—'); // absent ≠ zero
  });
});

describe('formatMoneyCompact', () => {
  it('picks the right magnitude', () => {
    expect(formatMoneyCompact(toMoney(1124.6, 'lakhs'))).toBe('₹11.25 Cr');
    expect(formatMoneyCompact(toMoney(6.38, 'crores'))).toBe('₹6.38 Cr');
    expect(formatMoneyCompact(toMoney(96.4, 'lakhs'))).toBe('₹96.40 L');
    expect(formatMoneyCompact(toMoney(8.91, 'lakhs'))).toBe('₹8.91 L');
    expect(formatMoneyCompact(toMoney(77_000, 'rupees'))).toBe('₹77,000');
    expect(formatMoneyCompact(toMoney(-226_000, 'rupees'))).toBe('−₹2.26 L');
    expect(formatMoneyCompact(null)).toBe('—');
  });
});

describe('formatPct', () => {
  it('rounds to 2dp and handles signs', () => {
    expect(formatPct(4.239130434782609, { signed: true })).toBe('+423.91%');
    expect(formatPct(0.08463949843260188)).toBe('8.46%');
    expect(formatPct(-0.9860344827586207, { signed: true })).toBe('−98.60%');
    expect(formatPct(0)).toBe('0.00%');
    expect(formatPct(null)).toBe('—');
  });
});

describe('misc formatters', () => {
  it('formats dates and short FY labels', () => {
    expect(formatDateIso('2016-07-11')).toBe('11 Jul 2016');
    expect(formatDateIso('29/10/2019')).toBe('29/10/2019'); // non-ISO passthrough
    expect(shortFy('2016-17')).toBe('16-17');
    expect(formatAxisMoney(63_800_000)).toBe('₹6.38 Cr');
    expect(formatAxisMoney(-2_260_000)).toBe('−₹22.60 L');
  });
});
