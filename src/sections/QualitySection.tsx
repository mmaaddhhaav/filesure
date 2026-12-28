import { useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import type { CompanyIntel } from '../lib/intel';
import type { IssueSeverity } from '../lib/intel/quality';
import { emitFocusFiling, emitFocusFy } from '../lib/uiBus';
import { Badge, Card, Expandable, FilingId, SectionHeader, SeverityDot } from '../components/primitives';

type SeverityFilter = 'all' | IssueSeverity;

/** Filing chip that jumps to the Filing Explorer with that filing pre-filtered. */
function FilingLink({ id }: { id: string }) {
  return (
    <a
      href="#explorer"
      title={`Open ${id} in the Filing Explorer`}
      onClick={() => emitFocusFiling(id)}
      className="rounded-md transition-opacity hover:opacity-75"
    >
      <FilingId id={id} />
    </a>
  );
}

function IssueCard({ issue }: { issue: CompanyIntel['issues'][number] }) {
  const isWarning = issue.severity === 'warning' || issue.severity === 'error';
  return (
    <Card className={`p-5 ${isWarning ? 'border-warn-100' : ''}`}>
      <div className="flex flex-wrap items-center gap-2">
        <SeverityDot severity={issue.severity} />
        <span className="font-mono text-xs font-semibold text-ink-faint">{issue.id}</span>
        <Badge tone={isWarning ? 'amber' : 'neutral'}>{issue.category.replace(/-/g, ' ')}</Badge>
        {issue.linkedFy ? <Badge tone="neutral">FY {issue.linkedFy}</Badge> : null}
      </div>
      <h3 className="mt-3 text-sm font-semibold leading-snug text-ink">{issue.title}</h3>
      {issue.linkedFy ? (
        <a
          href="#financials"
          onClick={() => emitFocusFy(issue.linkedFy!)}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-warn-700 underline decoration-warn-300 underline-offset-2 transition-colors hover:text-warn-600"
        >
          See FY {issue.linkedFy} in the financial chart <ArrowRight size={11} aria-hidden />
        </a>
      ) : null}
      <div className="mt-3">
        <Expandable summary={<span className="text-xs font-medium uppercase tracking-wider text-ink-faint">Evidence &amp; handling</span>} defaultOpen={isWarning}>
          <dl className="space-y-4 text-sm leading-relaxed">
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-warn-700">What happened</dt>
              <dd className="mt-1 text-ink-soft">{issue.whatHappened}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-forest-700">How FileSure handled it</dt>
              <dd className="mt-1 text-ink-soft">{issue.systemHandling}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-ink">What to verify</dt>
              <dd className="mt-1 text-ink-soft">{issue.verifyGuidance}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-ink-faint">Filings involved</dt>
              <dd className="mt-1.5 flex flex-wrap gap-1.5">
                {issue.filingIds.length > 0 ? (
                  issue.filingIds.map((id) => <FilingLink key={id} id={id} />)
                ) : (
                  <span className="text-xs italic text-ink-faint">No individual filing — this is a dataset-level finding</span>
                )}
              </dd>
            </div>
          </dl>
        </Expandable>
      </div>
    </Card>
  );
}

export function QualitySection({ intel }: { intel: CompanyIntel }) {
  const { issues, process } = intel;
  const [filter, setFilter] = useState<SeverityFilter>('all');
  const counts = {
    error: issues.filter((i) => i.severity === 'error').length,
    warning: issues.filter((i) => i.severity === 'warning').length,
    info: issues.filter((i) => i.severity === 'info').length,
  };
  const visible = filter === 'all' ? issues : issues.filter((i) => i.severity === filter);

  const filters: { key: SeverityFilter; label: string; count: number }[] = [
    { key: 'all', label: 'All findings', count: issues.length },
    { key: 'warning', label: 'Warnings', count: counts.warning },
    { key: 'info', label: 'Informational', count: counts.info },
  ];

  return (
    <section id="quality" aria-labelledby="quality-title" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6">
      <SectionHeader
        index="04"
        title="Data quality intelligence"
        description="What the filings disagree about, what FileSure did about it, and what you should verify before relying on any affected number. Nothing is hidden, corrected silently, or explained away."
      />

      <div className="mb-6 flex flex-wrap items-center gap-2 rounded-xl border border-forest-100 bg-forest-50 px-4 py-3 text-xs text-forest-800">
        <ShieldCheck size={14} aria-hidden />
        <span>
          <span className="font-semibold">Parsing layer:</span> {process.recordCount} records validated · {process.parseIssues.length} parse
          errors. Zero parse errors does <em>not</em> mean zero inconsistencies — the findings below are business-level issues the
          parser cannot see.
        </span>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter findings by severity">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            aria-pressed={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors ${
              filter === f.key
                ? 'border-forest-700 bg-forest-700 text-paper'
                : 'border-line bg-raised text-ink-soft hover:border-forest-300 hover:text-ink'
            }`}
          >
            {f.label} <span className="tabular-nums opacity-70">({f.count})</span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <Card className="mt-6 p-10 text-center text-sm text-ink-soft">
          No findings at this severity — adjust the filter to see the rest of the register.
        </Card>
      ) : (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          {visible.map((issue) => (
            <IssueCard key={issue.id} issue={issue} />
          ))}
        </div>
      )}
    </section>
  );
}
