/**
 * Tiny UI focus bus for cross-section navigation (final-stage addition).
 *
 * Clicking a data-quality finding can send the user to the affected financial
 * year in the chart, or to the affected filing in the Explorer. The sections
 * communicate through window CustomEvents so components stay decoupled and no
 * global state library is needed.
 */
const FILING_EVENT = 'filesure:focus-filing';
const FY_EVENT = 'filesure:focus-fy';

export function emitFocusFiling(id: string): void {
  window.dispatchEvent(new CustomEvent(FILING_EVENT, { detail: id }));
}

export function emitFocusFy(fyLabel: string): void {
  window.dispatchEvent(new CustomEvent(FY_EVENT, { detail: fyLabel }));
}

type FocusKind = 'filing' | 'fy';

export function onFocusDetail(kind: FocusKind, cb: (detail: string) => void): () => void {
  const name = kind === 'filing' ? FILING_EVENT : FY_EVENT;
  const handler = (e: Event) => cb((e as CustomEvent<string>).detail);
  window.addEventListener(name, handler);
  return () => window.removeEventListener(name, handler);
}
