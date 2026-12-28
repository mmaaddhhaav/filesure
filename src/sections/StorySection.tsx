import type { CompanyIntel } from '../lib/intel';
import type { StoryEvent } from '../lib/intel/story';
import { issuesById } from '../lib/intel';
import { formatDateIso } from '../lib/format';
import { Badge, FilingId, SectionHeader } from '../components/primitives';

const kindLabels: Record<StoryEvent['kind'], string> = {
  incorporation: 'Incorporation',
  accounts: 'Accounts',
  revision: 'Revision',
  'annual-return': 'Annual return',
  capital: 'Capital',
  loan: 'Loan',
  board: 'Board',
  gap: 'Gap',
};

const dotStyles: Record<StoryEvent['significance'], string> = {
  high: 'bg-forest-700 ring-forest-100',
  medium: 'bg-forest-300 ring-forest-50',
  low: 'bg-line-strong ring-paper-deep',
};

function EventCard({ event, issueLookup }: { event: StoryEvent; issueLookup: Map<string, CompanyIntel['issues'][number]> }) {
  return (
    <div className="rounded-xl border border-line bg-raised p-4 transition-colors hover:border-line-strong sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={event.kind === 'gap' ? 'amber' : 'neutral'}>{kindLabels[event.kind]}</Badge>
        <h3 className="text-sm font-semibold text-ink">{event.title}</h3>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-soft">{event.detail}</p>
      {event.filingIds.length > 0 || event.issueIds.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {event.filingIds.map((id) => (
            <FilingId key={id} id={id} />
          ))}
          {event.issueIds.map((id) => {
            const issue = issueLookup.get(id);
            return (
              <a
                key={id}
                href="#quality"
                title={issue?.title}
                className="inline-flex items-center rounded-md border border-warn-100 bg-warn-50 px-1.5 py-0.5 font-mono text-xs font-medium text-warn-800 transition-colors hover:bg-warn-100"
              >
                {id}
              </a>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function StorySection({ intel }: { intel: CompanyIntel }) {
  const lookup = issuesById(intel);
  return (
    <section id="story" aria-labelledby="story-title" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6">
      <SectionHeader
        index="02"
        title="Company story"
        description="Every event below comes directly from an MCA-style filing, in filing-date order. Amber tags mark findings from the data-quality register."
      />
      <ol className="relative ml-2 space-y-4 border-l border-line pl-4 sm:ml-3 sm:space-y-5 sm:pl-8" aria-label="Chronological company history">
        {intel.story.map((event) => (
          <li key={event.id} className="relative">
            <span
              aria-hidden
              className={`absolute -left-[calc(1rem+5px)] top-6 h-2.5 w-2.5 rounded-full ring-4 sm:-left-[calc(2rem+5px)] ${dotStyles[event.significance]}`}
            />
            <div className="grid gap-1 sm:grid-cols-[110px_1fr] sm:gap-4">
              <time
                dateTime={event.date.iso || event.fyLabel || undefined}
                className="pt-1 font-mono text-xs font-medium text-ink-faint sm:pt-5 sm:text-right"
              >
                {event.date.iso ? formatDateIso(event.date.iso) : event.fyLabel}
              </time>
              <EventCard event={event} issueLookup={lookup} />
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-6 text-xs leading-relaxed text-ink-faint">
        Significance: large dot = major event, small = routine. The FY 2020-21 entry is a coverage gap marker placed at the
        financial-year boundary — it is not a filing date. Loan events appear at their filed dates; see Data Quality for the
        chronology note.
      </p>
    </section>
  );
}
