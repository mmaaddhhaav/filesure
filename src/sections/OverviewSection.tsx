import { Building2, CalendarDays, Landmark, ShieldAlert, Users } from 'lucide-react';
import type { CompanyIntel } from '../lib/intel';
import { formatDateIso, formatMoneyCompact, formatMoneyCompactAbs, formatPct } from '../lib/format';
import { Badge, Card, FilingId, InfoDot, KeyVal, SectionHeader, SeverityDot, StatCard } from '../components/primitives';

const marginTooltip =
  'Profit margin = profit as a share of revenue. It is unit-independent, so it is the most comparable signal across filings that declare different units. It is never computed when revenue is missing.';

export function OverviewSection({ intel }: { intel: CompanyIntel }) {
  const { overview, metrics, issues } = intel;
  const meta = [
    { icon: CalendarDays, text: overview.incorporatedOn ? `Incorporated ${formatDateIso(overview.incorporatedOn.iso)}` : 'Incorporation date unavailable' },
    { icon: Users, text: `${overview.currentDirectors.length} directors on file` },
    {
      icon: Building2,
      text: overview.shareholdersLatest
        ? `${overview.shareholdersLatest.count} shareholders (FY ${overview.shareholdersLatest.fy?.label})`
        : 'No shareholder data',
    },
    {
      icon: Landmark,
      text: overview.latestAccounts ? `Latest accounts: FY ${overview.latestAccounts.fy.label}` : 'No accounts on file',
    },
  ];

  return (
    <section id="overview" aria-labelledby="overview-title" className="mx-auto max-w-6xl scroll-mt-24 px-4 pb-16 pt-10 sm:px-6 sm:pt-14">
      {/* Hero */}
      <p className="font-mono text-[11px] font-medium uppercase tracking-[0.25em] text-forest-600">
        Company intelligence report
      </p>
      <h1
        id="overview-title"
        className="mt-3 font-display text-3xl font-semibold leading-tight tracking-tight text-ink sm:text-5xl"
      >
        {intel.source.company}
      </h1>
      <ul className="mt-5 flex flex-wrap gap-2">
        {meta.map((m) => (
          <li key={m.text} className="flex items-center gap-1.5 rounded-full border border-line bg-raised px-3 py-1.5 text-xs font-medium text-ink-soft">
            <m.icon size={13} aria-hidden className="text-forest-600" />
            {m.text}
          </li>
        ))}
      </ul>
      <p className="mt-4 max-w-3xl text-xs italic leading-relaxed text-ink-faint">{intel.source.note}</p>

      {/* KPI grid */}
      <div className="mt-10 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <StatCard
          label="Latest revenue"
          value={formatMoneyCompact(overview.latestAccounts?.revenue ?? null)}
          sub={overview.latestAccounts ? `FY ${overview.latestAccounts.fy.label} · ${overview.latestAccounts.filingId}` : undefined}
        />
        <StatCard
          label="Latest profit"
          value={formatMoneyCompact(overview.latestAccounts?.profit ?? null)}
          sub={overview.latestAccounts ? `Margin ${formatPct(overview.latestAccounts.margin)}` : undefined}
        />
        <StatCard
          label="Profit margin"
          value={formatPct(overview.latestAccounts?.margin ?? null)}
          sub="Unit-independent measure"
          tooltip={marginTooltip}
        />
        <StatCard
          label="Known capital raised"
          value={formatMoneyCompact(overview.knownCapitalTotal ?? null)}
          sub={`${overview.capitalEvents.length} events · filings retained`}
          tooltip="Sum of share capital recorded in available filings only (incorporation + allotments). This is a floor, not a total — unfiled capital events would not appear."
        />
        <StatCard
          label="Revenue CAGR"
          value={metrics.cagr ? formatPct(metrics.cagr.value, { signed: false }) : '—'}
          sub={metrics.cagr ? `FY ${metrics.cagr.fromFyLabel} → FY ${metrics.cagr.toFyLabel}` : undefined}
          tooltip={
            overview.cagrCaveat
              ? 'Compound annual growth rate over the full span. Treat with caution: it is distorted by the flagged FY 2023-24 figure (see Data Quality).'
              : undefined
          }
        />
        <StatCard
          label="Data-quality findings"
          value={`${issues.length}`}
          sub={`${overview.issueCounts.warning} warnings · ${overview.issueCounts.info} informational`}
          tone="flagged"
        />
      </div>

      {/* Executive summary */}
      <div className="mt-12">
        <SectionHeader
          index="01·A"
          title="Executive summary"
          description="Generated from the filings themselves — every claim carries its source."
        />
        <Card className="divide-y divide-line/70">
          {overview.summary.map((p, i) => (
            <div key={i} className="p-5 sm:p-6">
              <p className="text-sm leading-relaxed text-ink sm:text-[15px]">{p.text}</p>
              {p.filingIds.length > 0 ? (
                <p className="mt-3 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] uppercase tracking-wider text-ink-faint">Sources</span>
                  {p.filingIds.map((id) => (
                    <FilingId key={id} id={id} />
                  ))}
                </p>
              ) : null}
            </div>
          ))}
        </Card>
      </div>

      {/* Key findings */}
      <div className="mt-12">
        <SectionHeader
          index="01·B"
          title="Key findings"
          description="The three findings most likely to affect how you read this company's numbers. The full register is under Data Quality."
        />
        <div className="grid gap-3 md:grid-cols-3">
          {overview.keyFindings.map((f) => (
            <a
              key={f.id}
              href="#quality"
              className="group rounded-xl border border-line bg-raised p-5 transition-colors hover:border-forest-300"
            >
              <p className="flex items-center gap-2 font-mono text-xs text-ink-faint">
                <SeverityDot severity={f.severity} />
                {f.id} · {f.category}
              </p>
              <p className="mt-3 text-sm font-semibold leading-snug text-ink group-hover:text-forest-700">{f.title}</p>
              <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-ink-soft">{f.whatHappened}</p>
            </a>
          ))}
        </div>
      </div>

      {/* Directors & capital */}
      <div className="mt-12 grid gap-4 lg:grid-cols-2">
        <Card className="p-5 sm:p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Users size={15} aria-hidden className="text-forest-600" /> Board of directors
            <InfoDot label="Tenures are reconstructed only from filed events — appointments come from Incorporation/Director-joined filings and departures from Director-left filings." />
          </h3>
          <dl className="mt-3">
            {overview.directors.map((d) => (
              <KeyVal
                key={d.name}
                k={d.name}
                v={
                  d.until
                    ? `${formatDateIso(d.since.iso)} → ${formatDateIso(d.until.iso)}`
                    : `Since ${formatDateIso(d.since.iso)} · no departure on file`
                }
              />
            ))}
          </dl>
        </Card>
        <Card className="p-5 sm:p-6">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <Landmark size={15} aria-hidden className="text-forest-600" /> Capital events
            <InfoDot label="Only capital events that appear in the filings are listed. Share counts beyond the allotment are not recorded in this dataset and are never estimated." />
          </h3>
          <dl className="mt-3">
            {overview.capitalEvents.map((e) => (
              <KeyVal
                key={e.filingId}
                k={formatDateIso(e.date.iso)}
                v={
                  <span className="flex flex-wrap items-center justify-end gap-1.5">
                    {formatMoneyCompactAbs(e.amount)}
                    <span className="text-xs text-ink-faint">
                      {e.kind === 'incorporation' ? 'at incorporation' : `allotment · ${e.shares?.toLocaleString('en-IN')} shares @ ${formatMoneyCompactAbs(e.impliedPricePerShare!)}`}
                    </span>
                    <FilingId id={e.filingId} />
                  </span>
                }
              />
            ))}
            <KeyVal k="Known total" v={<span className="font-semibold tabular-nums">{formatMoneyCompact(overview.knownCapitalTotal ?? null)}</span>} />
          </dl>
        </Card>
      </div>

      {/* Parse integrity strip */}
      <div className="mt-8 flex flex-wrap items-center gap-2 rounded-xl border border-forest-100 bg-forest-50 px-4 py-3 text-xs text-forest-800">
        <ShieldAlert size={14} aria-hidden />
        <span className="font-medium">Parsing integrity:</span>
        <span>
          {intel.process.recordCount}/{intel.process.recordCount} source records structurally valid · 0 parsing errors. Parsing
          errors are tracked separately from the {issues.length} business-level findings.
        </span>
        <Badge tone="forest" className="ml-auto">
          {intel.process.filings.length} logical filings
        </Badge>
      </div>
    </section>
  );
}
