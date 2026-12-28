import { Fragment, useEffect, useMemo, useState } from 'react';
import { ChevronDown, Search, SearchX } from 'lucide-react';
import type { CompanyIntel } from '../lib/intel';
import type { NormalizedFiling } from '../lib/types';
import { onFocusDetail } from '../lib/uiBus';
import { formatDateIso, formatMoneyCompact, formatMoneyCompactAbs, formatPct } from '../lib/format';
import { Badge, Card, Expandable, FilingId, KeyVal, SectionHeader } from '../components/primitives';

const formLabels: Record<NormalizedFiling['form'], string> = {
  Incorporation: 'Incorporation',
  Accounts: 'Accounts',
  'Annual return': 'Annual return',
  'Share allotment': 'Share allotment',
  'Loan registered': 'Loan registered',
  'Loan repaid': 'Loan repaid',
  'Director joined': 'Director joined',
  'Director left': 'Director left',
};

function keyDetail(f: NormalizedFiling): string {
  switch (f.data.kind) {
    case 'accounts':
      return `${formatMoneyCompact(f.data.revenue)} revenue · ${formatMoneyCompact(f.data.profit)} profit`;
    case 'incorporation':
      return `${f.data.directors.join(', ')} · capital ${formatMoneyCompactAbs(f.data.capital)}`;
    case 'annualReturn':
      return `${f.data.shareholders} shareholder${f.data.shareholders === 1 ? '' : 's'}`;
    case 'shareAllotment':
      return `${formatMoneyCompactAbs(f.data.raised)} raised · ${f.data.shares.toLocaleString('en-IN')} shares`;
    case 'loan':
      return `${f.data.direction} · ${formatMoneyCompactAbs(f.data.amount)} · ${f.data.lender}`;
    case 'director':
      return `${f.data.name} ${f.data.direction}`;
  }
}

function searchHaystack(f: NormalizedFiling): string {
  const parts: string[] = [f.id, f.form, f.filed.original, f.filed.iso, f.financialYear?.label ?? '', keyDetail(f)];
  if (f.data.kind === 'director') parts.push(f.data.name);
  if (f.data.kind === 'loan') parts.push(f.data.lender);
  if (f.data.kind === 'incorporation') parts.push(...f.data.directors);
  if (f.data.kind === 'accounts' && f.data.note) parts.push(f.data.note);
  return parts.join(' ').toLowerCase();
}

function FilingDetail({ intel, filing }: { intel: CompanyIntel; filing: NormalizedFiling }) {
  const affected = intel.issues.filter((i) => i.filingIds.includes(filing.id));
  const source = intel.process.sourceRecords[filing.recordIndex];
  const duplicateVariants = filing.duplicates.map((d) => ({
    index: d.recordIndex,
    original: intel.process.sourceRecords[d.recordIndex],
    filed: d.filedOriginal,
  }));
  return (
    <div className="grid gap-6 border-t border-line bg-paper/60 p-4 sm:p-5 lg:grid-cols-2">
      <div>
        <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Normalized record</h4>
        <dl className="mt-2">
          <KeyVal k="Filing ID" v={<FilingId id={filing.id} />} />
          <KeyVal k="Type" v={formLabels[filing.form]} />
          <KeyVal
            k="Filed"
            v={
              filing.filed.format === 'iso'
                ? `${formatDateIso(filing.filed.iso)}`
                : `${formatDateIso(filing.filed.iso)} (from "${filing.filed.original}")`
            }
          />
          <KeyVal k="Financial year" v={filing.financialYear ? `FY ${filing.financialYear.label} (Apr–Mar)` : '— (event filing)'} />
          {filing.data.kind === 'accounts' ? (
            <>
              <KeyVal
                k="Revenue"
                v={
                  <span className="tabular-nums">
                    {formatMoneyCompact(filing.data.revenue)}{' '}
                    <span className="text-xs text-ink-faint">
                      ({filing.data.revenue.asFiled.toLocaleString('en-IN')} {filing.data.revenue.unit} as filed)
                    </span>
                  </span>
                }
              />
              <KeyVal
                k="Profit"
                v={
                  <span className="tabular-nums">
                    {formatMoneyCompact(filing.data.profit)}{' '}
                    <span className="text-xs text-ink-faint">
                      ({filing.data.profit.asFiled.toLocaleString('en-IN')} {filing.data.profit.unit} as filed)
                    </span>
                  </span>
                }
              />
              <KeyVal
                k="Margin"
                v={formatPct(filing.data.revenue.inr !== 0 ? filing.data.profit.inr / filing.data.revenue.inr : null)}
              />
              {filing.data.note ? <KeyVal k="Filing note" v={filing.data.note} /> : null}
            </>
          ) : null}
          {filing.data.kind === 'incorporation' ? (
            <>
              <KeyVal k="Directors" v={filing.data.directors.join(', ')} />
              <KeyVal k="Capital" v={`${formatMoneyCompactAbs(filing.data.capital)} as filed`} />
            </>
          ) : null}
          {filing.data.kind === 'shareAllotment' ? (
            <>
              <KeyVal k="Shares allotted" v={filing.data.shares.toLocaleString('en-IN')} />
              <KeyVal k="Raised" v={formatMoneyCompactAbs(filing.data.raised)} />
              <KeyVal k="Implied price/share" v={`${formatMoneyCompactAbs(filing.data.impliedPricePerShare)} (derived)`} />
            </>
          ) : null}
          {filing.data.kind === 'loan' ? (
            <>
              <KeyVal k="Direction" v={filing.data.direction === 'registered' ? 'Loan registered' : 'Loan repaid'} />
              <KeyVal k="Lender" v={filing.data.lender} />
              <KeyVal k="Amount" v={formatMoneyCompactAbs(filing.data.amount)} />
            </>
          ) : null}
          {filing.data.kind === 'director' ? <KeyVal k="Director" v={filing.data.name} /> : null}
          {filing.data.kind === 'annualReturn' ? <KeyVal k="Shareholders" v={filing.data.shareholders} /> : null}
          {filing.supersededBy ? <KeyVal k="Superseded by" v={<FilingId id={filing.supersededBy} />} /> : null}
          {filing.supersedes ? <KeyVal k="Supersedes" v={<FilingId id={filing.supersedes} />} /> : null}
          {duplicateVariants.length > 0 ? (
            <KeyVal
              k="Duplicate variants"
              v={
                <span className="flex flex-col items-end gap-1">
                  {duplicateVariants.map((d) => (
                    <span key={d.index} className="font-mono text-xs text-ink-faint">
                      record #{d.index + 1} · filed "{d.filed}"
                    </span>
                  ))}
                </span>
              }
            />
          ) : null}
        </dl>
        {affected.length > 0 ? (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {affected.map((i) => (
              <a key={i.id} href="#quality" title={i.title}>
                <Badge tone={i.severity === 'info' ? 'neutral' : 'amber'}>
                  {i.id} · {i.category.replace(/-/g, ' ')}
                </Badge>
              </a>
            ))}
          </div>
        ) : null}
      </div>
      <div className="min-w-0">
        <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-faint">
          Original record — verbatim (record #{filing.recordIndex + 1})
        </h4>
        <pre className="mt-2 max-h-80 overflow-auto rounded-lg border border-line bg-raised p-3 font-mono text-[11px] leading-relaxed text-ink-soft">
          {JSON.stringify(source, null, 2)}
        </pre>
        {duplicateVariants.length > 0 ? (
          <>
            <h4 className="mt-4 text-xs font-semibold uppercase tracking-wider text-ink-faint">Duplicate variants (verbatim)</h4>
            {duplicateVariants.map((d) => (
              <pre
                key={d.index}
                className="mt-2 max-h-40 overflow-auto rounded-lg border border-line bg-raised p-3 font-mono text-[11px] leading-relaxed text-ink-soft"
              >
                {JSON.stringify(d.original, null, 2)}
              </pre>
            ))}
          </>
        ) : null}
      </div>
    </div>
  );
}

export function ExplorerSection({ intel }: { intel: CompanyIntel }) {
  const [query, setQuery] = useState('');
  const [formFilter, setFormFilter] = useState<string>('all');
  const [fyFilter, setFyFilter] = useState<string>('all');
  const [expanded, setExpanded] = useState<string | null>(null);

  // Cross-section navigation: a data-quality finding can open its filing here.
  useEffect(
    () =>
      onFocusDetail('filing', (id) => {
        setQuery(id);
        setFormFilter('all');
        setFyFilter('all');
        setExpanded(id);
      }),
    [],
  );

  const forms = useMemo(() => [...new Set(intel.process.filings.map((f) => f.form))].sort(), [intel]);
  const fys = useMemo(
    () => [...new Set(intel.process.filings.map((f) => f.financialYear?.label).filter((l): l is string => l !== undefined))].sort(),
    [intel],
  );

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return intel.process.filings.filter((f) => {
      if (formFilter !== 'all' && f.form !== formFilter) return false;
      if (fyFilter === 'none' && f.financialYear !== null) return false;
      if (fyFilter !== 'all' && fyFilter !== 'none' && f.financialYear?.label !== fyFilter) return false;
      if (q && !searchHaystack(f).includes(q)) return false;
      return true;
    });
  }, [intel, query, formFilter, fyFilter]);

  const hasFilters = query.trim() !== '' || formFilter !== 'all' || fyFilter !== 'all';

  const summaryRow = (f: NormalizedFiling) => (
    <span className="grid flex-1 grid-cols-2 items-center gap-x-4 gap-y-1 sm:flex sm:grid-cols-none sm:flex-wrap sm:items-center sm:gap-4">
      <span className="font-mono text-xs font-semibold text-ink">{f.id}</span>
      <span className="text-xs text-ink-soft">{formLabels[f.form]}</span>
      <span className="text-xs tabular-nums text-ink-soft">{formatDateIso(f.filed.iso)}</span>
      <span className="text-xs tabular-nums text-ink-faint">{f.financialYear ? `FY ${f.financialYear.label}` : '—'}</span>
      <span className="col-span-2 truncate text-xs text-ink sm:col-span-1 sm:max-w-[16rem]">{keyDetail(f)}</span>
    </span>
  );

  const flagsFor = (f: NormalizedFiling) => {
    const affected = intel.issues.filter((i) => i.filingIds.includes(f.id));
    return affected.length > 0 ? (
      <span className="flex gap-1">
        {affected.map((i) => (
          <Badge key={i.id} tone={i.severity === 'info' ? 'neutral' : 'amber'}>
            {i.id}
          </Badge>
        ))}
      </span>
    ) : (
      <span className="text-xs text-ink-faint">—</span>
    );
  };

  return (
    <section id="explorer" aria-labelledby="explorer-title" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6">
      <SectionHeader
        index="05"
        title="Filing explorer"
        description="Every source filing — searchable, filterable, expandable. Each record shows the normalized view next to the verbatim original, including duplicate variants and revision links."
      />

      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search filings</span>
          <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID, type, name, lender, amount…"
            className="w-full rounded-lg border border-line bg-raised py-2.5 pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint focus:border-forest-300 focus:outline-none"
          />
        </label>
        <div className="flex gap-2">
          <label className="flex-1 sm:flex-none">
            <span className="sr-only">Filter by type</span>
            <select
              value={formFilter}
              onChange={(e) => setFormFilter(e.target.value)}
              className="w-full rounded-lg border border-line bg-raised px-3 py-2.5 text-sm text-ink focus:border-forest-300 focus:outline-none"
            >
              <option value="all">All types</option>
              {forms.map((form) => (
                <option key={form} value={form}>
                  {formLabels[form]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex-1 sm:flex-none">
            <span className="sr-only">Filter by financial year</span>
            <select
              value={fyFilter}
              onChange={(e) => setFyFilter(e.target.value)}
              className="w-full rounded-lg border border-line bg-raised px-3 py-2.5 text-sm text-ink focus:border-forest-300 focus:outline-none"
            >
              <option value="all">All years</option>
              {fys.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
              <option value="none">Event filings (no FY)</option>
            </select>
          </label>
          {hasFilters ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setFormFilter('all');
                setFyFilter('all');
              }}
              className="rounded-lg border border-line bg-raised px-3 py-2.5 text-sm font-medium text-ink-soft transition-colors hover:border-forest-300 hover:text-ink"
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>

      <p className="mt-3 text-xs text-ink-faint" aria-live="polite">
        Showing {rows.length} of {intel.process.filings.length} logical filings · {intel.process.recordCount} raw records ·{' '}
        {intel.process.parseIssues.length} failed validation
      </p>

      {rows.length === 0 ? (
        <Card className="mt-4 flex flex-col items-center gap-2 p-12 text-center">
          <SearchX size={20} aria-hidden className="text-ink-faint" />
          <p className="text-sm font-medium text-ink">No filings match your filters</p>
          <p className="text-xs text-ink-soft">Try a different search term, or clear the filters to see all records.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFormFilter('all');
              setFyFilter('all');
            }}
            className="mt-2 rounded-lg bg-forest-700 px-3.5 py-2 text-xs font-medium text-paper transition-colors hover:bg-forest-600"
          >
            Clear filters
          </button>
        </Card>
      ) : (
        <>
          {/* Desktop table */}
          <Card className="mt-4 hidden overflow-hidden md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line bg-paper/70 text-[11px] uppercase tracking-wider text-ink-faint">
                  <th scope="col" className="w-8 px-3 py-3 sr-only">
                    Expand
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">Filing ID</th>
                  <th scope="col" className="px-3 py-3 font-medium">Type</th>
                  <th scope="col" className="px-3 py-3 font-medium">Filed</th>
                  <th scope="col" className="px-3 py-3 font-medium">FY</th>
                  <th scope="col" className="px-3 py-3 font-medium">Details</th>
                  <th scope="col" className="px-3 py-3 font-medium">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/70">
                {rows.map((f) => (
                  <Fragment key={f.id}>
                    <tr className={`transition-colors ${expanded === f.id ? 'bg-forest-50' : 'hover:bg-paper/70'}`}>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          aria-expanded={expanded === f.id}
                          aria-label={`Toggle details for ${f.id}`}
                          onClick={() => setExpanded(expanded === f.id ? null : f.id)}
                          className="rounded p-1 text-ink-faint hover:text-forest-700"
                        >
                          <ChevronDown size={14} aria-hidden className={`transition-transform ${expanded === f.id ? 'rotate-180' : ''}`} />
                        </button>
                      </td>
                      <td className="px-3 py-3">
                        <button type="button" className="font-mono text-xs font-semibold text-ink" onClick={() => setExpanded(expanded === f.id ? null : f.id)}>
                          {f.id}
                        </button>
                      </td>
                      <td className="px-3 py-3 text-xs text-ink-soft">{formLabels[f.form]}</td>
                      <td className="px-3 py-3 text-xs tabular-nums text-ink-soft">{formatDateIso(f.filed.iso)}</td>
                      <td className="px-3 py-3 text-xs tabular-nums text-ink-faint">{f.financialYear ? `FY ${f.financialYear.label}` : '—'}</td>
                      <td className="px-3 py-3 text-xs text-ink">{keyDetail(f)}</td>
                      <td className="px-3 py-3">{flagsFor(f)}</td>
                    </tr>
                    {expanded === f.id ? (
                      <tr>
                        <td colSpan={7} className="p-0">
                          <FilingDetail intel={intel} filing={f} />
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </Card>

          {/* Mobile cards */}
          <div className="mt-4 space-y-3 md:hidden">
            {rows.map((f) => (
              <Card key={f.id} className="overflow-hidden">
                <div className="p-4">
                  <Expandable
                    summary={summaryRow(f)}
                    open={expanded === f.id}
                    onToggle={(open) => setExpanded(open ? f.id : null)}
                  />
                </div>
                {expanded === f.id ? <FilingDetail intel={intel} filing={f} /> : null}
              </Card>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
