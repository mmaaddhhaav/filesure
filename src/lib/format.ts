import type { Money } from './pipeline/units';

/**
 * Presentation formatters — the only place currency/percent/date strings are
 * built. Pure and unit-tested. The intelligence layer computes numbers; these
 * functions never alter values, only render them.
 */

/** Indian digit grouping: 112460000 → "11,24,60,000"; 1840000 → "18,40,000". */
export function formatIndianNumber(n: number): string {
  const s = String(Math.abs(Math.round(n)));
  if (s.length <= 3) return s;
  const head = s.slice(0, -3);
  const tail = s.slice(-3);
  return `${head.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${tail}`;
}

function trim2(n: number): string {
  return (Math.round(n * 100) / 100).toFixed(2);
}

function signed(inr: number): string {
  return inr < 0 ? '\u2212' : '';
}

/** Full precision with Indian grouping: −₹11,24,60,000. */
export function formatMoneyFull(m: Money | null | undefined): string {
  if (!m) return '\u2014'; // em dash for absent values — never "0"
  return `${signed(m.inr)}\u20B9${formatIndianNumber(m.inr)}`;
}

/** Compact: ≥ ₹1 Cr in crores, ≥ ₹1 L in lakhs, else whole rupees. */
export function formatMoneyCompact(m: Money | null | undefined): string {
  if (!m) return '\u2014';
  const abs = Math.abs(m.inr);
  if (abs >= 10_000_000) return `${signed(m.inr)}\u20B9${trim2(abs / 10_000_000)} Cr`;
  if (abs >= 100_000) return `${signed(m.inr)}\u20B9${trim2(abs / 100_000)} L`;
  return `${signed(m.inr)}\u20B9${formatIndianNumber(abs)}`;
}

/** Compact without the sign, for prose like "a loss of ₹3.10 L". */
export function formatMoneyCompactAbs(m: Money): string {
  return formatMoneyCompact({ ...m, inr: Math.abs(m.inr) });
}

/**
 * Percent from a fraction: 4.2391 → "+423.91%"; 0.0846 → "8.46%"; null → "—".
 * Growth uses signed=true; margins typically signed=false.
 */
export function formatPct(fraction: number | null | undefined, opts?: { signed?: boolean }): string {
  if (fraction === null || fraction === undefined || Number.isNaN(fraction)) return '\u2014';
  const pct = Math.abs(Math.round(fraction * 10000) / 100);
  const [int, dec] = pct.toFixed(2).split('.');
  const sign = fraction < 0 ? '\u2212' : opts?.signed && fraction > 0 ? '+' : '';
  return `${sign}${formatIndianNumber(Number(int))}.${dec}%`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2019-10-29" → "29 Oct 2019". */
export function formatDateIso(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

export function formatFyLabel(label: string): string {
  return `FY ${label}`;
}

/** Short axis label: "2016-17" → "16-17". */
export function shortFy(label: string): string {
  return label.replace(/^\d{2}/, '');
}

/** Chart axis tick: 63800000 → "₹6.38 Cr"; −2260000 → "−₹22.60 L". */
export function formatAxisMoney(v: number): string {
  const sign = v < 0 ? '\u2212' : '';
  const abs = Math.abs(v);
  if (abs >= 10_000_000) return `${sign}\u20B9${trim2(abs / 10_000_000)} Cr`;
  if (abs >= 100_000) return `${sign}\u20B9${trim2(abs / 100_000)} L`;
  return `${sign}\u20B9${abs}`;
}
