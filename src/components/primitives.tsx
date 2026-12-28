import { useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown, Info } from 'lucide-react';
import type { IssueSeverity } from '../lib/intel/quality';

/** Surfaces */
export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-xl border border-line bg-raised ${className}`}>{children}</div>;
}

/** Numbered editorial section header — the recurring section pattern. */
export function SectionHeader({
  index,
  title,
  description,
}: {
  index: string;
  title: string;
  description: string;
}) {
  return (
    <div className="mb-8 sm:mb-10">
      <div className="flex items-center gap-4">
        <span className="font-mono text-xs tracking-[0.2em] text-forest-600">{index}</span>
        <span aria-hidden className="h-px flex-1 bg-line" />
      </div>
      <h2 className="mt-4 font-display text-2xl font-semibold tracking-tight text-ink sm:text-3xl">{title}</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft sm:text-base">{description}</p>
    </div>
  );
}

type BadgeTone = 'forest' | 'amber' | 'danger' | 'neutral' | 'ink';
const badgeTones: Record<BadgeTone, string> = {
  forest: 'bg-forest-100 text-forest-800 border-forest-100',
  amber: 'bg-warn-100 text-warn-800 border-warn-100',
  danger: 'bg-danger-50 text-danger-700 border-danger-50',
  neutral: 'bg-paper text-ink-soft border-line',
  ink: 'bg-ink text-paper border-ink',
};

export function Badge({
  tone = 'neutral',
  className = '',
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${badgeTones[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

/** Filing ID chip — the traceability unit, always monospace. */
export function FilingId({ id }: { id: string }) {
  return (
    <span className="inline-flex items-center rounded-md border border-forest-100 bg-forest-50 px-1.5 py-0.5 font-mono text-xs font-medium text-forest-800">
      {id}
    </span>
  );
}

/**
 * Accessible tooltip: hover, focus, and tap all reveal it. The bubble is
 * horizontally re-aligned just before it opens so it never spills past the
 * viewport edge on narrow screens (the previous fixed centring caused
 * clipping and page-level horizontal overflow on mobile).
 */
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const tipRef = useRef<HTMLSpanElement>(null);
  const [align, setAlign] = useState<'center' | 'start' | 'end'>('center');

  const updateAlign = () => {
    const tip = tipRef.current;
    if (!tip) return;
    const wrap = tip.parentElement;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const margin = 12;
    const half = tip.offsetWidth / 2 || 112;
    const centre = rect.left + rect.width / 2;
    if (centre + half > window.innerWidth - margin) setAlign('end');
    else if (centre - half < margin) setAlign('start');
    else setAlign('center');
  };

  const alignClasses = {
    center: 'left-1/2 -translate-x-1/2',
    start: 'left-0',
    end: 'right-0',
  } as const;

  return (
    <span
      className="group relative inline-flex items-center align-middle"
      onMouseEnter={updateAlign}
      onFocus={updateAlign}
      onMouseLeave={() => setAlign('center')}
      onBlur={() => setAlign('center')}
    >
      {children}
      <span
        ref={tipRef}
        role="tooltip"
        className={`pointer-events-none absolute bottom-full z-40 mb-2 w-52 rounded-lg border border-line-strong bg-ink px-3 py-2 text-xs font-normal leading-relaxed text-paper opacity-0 shadow-xl transition-opacity duration-150 group-focus-within:opacity-100 group-hover:opacity-100 sm:w-56 ${alignClasses[align]}`}
      >
        {label}
      </span>
    </span>
  );
}

export function InfoDot({ label }: { label: string }) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={`Explanation: ${label}`}
        className="rounded-full p-0.5 text-ink-faint transition-colors hover:text-forest-600"
      >
        <Info size={13} strokeWidth={2} aria-hidden />
      </button>
    </Tooltip>
  );
}

export function SeverityDot({ severity }: { severity: IssueSeverity }) {
  const styles: Record<IssueSeverity, string> = {
    error: 'bg-danger-600',
    warning: 'bg-warn-600',
    info: 'bg-forest-500',
  };
  return (
    <span className="relative inline-flex">
      <span aria-hidden className={`h-2 w-2 rounded-full ${styles[severity]}`} />
      <span className="sr-only">{severity}</span>
    </span>
  );
}

/** KPI stat card. Values always arrive from the intelligence engine. */
export function StatCard({
  label,
  value,
  sub,
  tooltip,
  tone = 'default',
}: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  tooltip?: string;
  tone?: 'default' | 'flagged';
}) {
  return (
    <div
      className={`rounded-xl border p-4 sm:p-5 ${
        tone === 'flagged' ? 'border-warn-100 bg-warn-50' : 'border-line bg-raised'
      }`}
    >
      <p className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-ink-faint">
        {label}
        {tooltip ? <InfoDot label={tooltip} /> : null}
      </p>
      <p className="mt-2 text-xl font-semibold tabular-nums tracking-tight text-ink sm:text-2xl">{value}</p>
      {sub ? <p className="mt-1.5 text-xs leading-relaxed text-ink-soft">{sub}</p> : null}
    </div>
  );
}

/** Disclosure with accessible semantics and a quiet chevron. */
export function Expandable({
  summary,
  children,
  defaultOpen = false,
  open,
  onToggle,
}: {
  summary: ReactNode;
  children?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (open: boolean) => void;
}) {
  const [internal, setInternal] = useState(defaultOpen);
  const isControlled = open !== undefined;
  const expanded = isControlled ? open! : internal;
  const id = useId();
  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={id}
        className="flex w-full items-center justify-between gap-3 text-left"
        onClick={() => {
          const next = !expanded;
          if (!isControlled) setInternal(next);
          onToggle?.(next);
        }}
      >
        <span className="min-w-0 flex-1">{summary}</span>
        <ChevronDown
          size={16}
          aria-hidden
          className={`shrink-0 text-ink-faint transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`}
        />
      </button>
      {expanded ? (
        <div id={id} className="pt-3">
          {children}
        </div>
      ) : null}
    </div>
  );
}

/** Key/value row used across detail panels. */
export function KeyVal({ k, v, mono = false }: { k: string; v: ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-line/60 py-2 last:border-0">
      <dt className="shrink-0 text-xs text-ink-faint">{k}</dt>
      <dd className={`text-right text-sm text-ink ${mono ? 'font-mono text-xs' : ''}`}>{v}</dd>
    </div>
  );
}

/** Callout panel for warnings / hypotheticals / integrity notes. */
export function Callout({
  tone = 'amber',
  title,
  icon,
  children,
}: {
  tone?: 'amber' | 'forest' | 'danger';
  title?: string;
  icon?: ReactNode;
  children: ReactNode;
}) {
  const tones = {
    amber: 'border-warn-100 bg-warn-50 text-warn-800',
    forest: 'border-forest-100 bg-forest-50 text-forest-800',
    danger: 'border-danger-50 bg-danger-50 text-danger-700',
  };
  return (
    <div className={`rounded-xl border p-4 text-sm leading-relaxed ${tones[tone]}`}>
      {title ? (
        <p className="flex items-center gap-2 font-semibold">
          {icon}
          {title}
        </p>
      ) : null}
      <div className={title ? 'mt-1.5' : ''}>{children}</div>
    </div>
  );
}

/** Toggle switch (used for the hypothetical-comparison mode). */
export function Switch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2.5 text-sm font-medium text-ink-soft transition-colors hover:text-ink"
    >
      <span
        aria-hidden
        className={`relative inline-block h-5 w-9 shrink-0 rounded-full transition-colors duration-200 ${
          checked ? 'bg-forest-600' : 'bg-line-strong'
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-raised shadow transition-all duration-200 ${
            checked ? 'left-[1.125rem]' : 'left-0.5'
          }`}
        />
      </span>
      {label}
    </button>
  );
}
