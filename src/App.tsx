import { Component, useEffect, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import rawDataset from './data/filings.json';
import { buildIntel } from './lib/intel';
import type { CompanyIntel } from './lib/intel';
import { OverviewSection } from './sections/OverviewSection';
import { StorySection } from './sections/StorySection';
import { FinancialsSection } from './sections/FinancialsSection';
import { QualitySection } from './sections/QualitySection';
import { ExplorerSection } from './sections/ExplorerSection';

// Built once at module scope: the pipeline is pure, deterministic and frozen.
// A failure here is caught and rendered as a proper error state — never a
// partial report.
let intel: CompanyIntel | null = null;
let intelError: string | null = null;
try {
  intel = buildIntel(rawDataset);
} catch (e) {
  intelError = e instanceof Error ? e.message : String(e);
}

const NAV = [
  { id: 'overview', label: 'Overview' },
  { id: 'story', label: 'Story' },
  { id: 'financials', label: 'Financials' },
  { id: 'quality', label: 'Data Quality' },
  { id: 'explorer', label: 'Filings' },
];

class ErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: Error) {
    return { error: error.message };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('FileSure crashed:', error, info.componentStack);
  }
  render() {
    const message = this.state.error ?? intelError;
    if (message) {
      return (
        <div className="mx-auto max-w-xl px-6 py-24 text-center">
          <h1 className="font-display text-2xl font-semibold text-ink">Something went wrong</h1>
          <p className="mt-3 text-sm leading-relaxed text-ink-soft">
            The intelligence engine could not process the dataset. FileSure shows no partial figures in this state — data
            integrity comes before presentation.
          </p>
          <pre className="mt-4 overflow-auto rounded-lg border border-line bg-raised p-3 text-left font-mono text-xs text-danger-700">
            {message}
          </pre>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="mt-6 rounded-lg bg-forest-700 px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-forest-600"
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function useActiveSection(ids: string[]): [string, (id: string) => void] {
  const [observed, setObserved] = useState(ids[0]!);
  const [clicked, setClicked] = useState<string | null>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setObserved(entry.target.id);
      },
      { rootMargin: '-25% 0px -65% 0px' },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [ids.join('|')]);

  // Clicking a nav chip sets it immediately (no lag while smooth-scrolling
  // passes through intermediate sections); the observer confirms afterwards.
  const setActive = (id: string) => {
    setClicked(id);
    window.setTimeout(() => setClicked(null), 1200);
  };
  return [clicked ?? observed, setActive];
}

function Product({ intel }: { intel: CompanyIntel }) {
  const [active, setActive] = useActiveSection(NAV.map((n) => n.id));

  // Keep the active nav chip visible on narrow screens where the strip scrolls.
  useEffect(() => {
    const chip = document.querySelector(`nav[aria-label="Report sections"] a[href="#${active}"]`);
    chip?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [active]);
  return (
    <div className="min-h-screen">
      <a
        href="#overview"
        className="sr-only rounded-lg bg-forest-700 px-4 py-2 text-sm font-medium text-paper focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50"
      >
        Skip to report
      </a>
      <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex h-14 items-center justify-between">
            <a href="#overview" className="flex items-center gap-2.5">
              <span
                aria-hidden
                className="grid h-8 w-8 place-items-center rounded-lg bg-forest-700 font-display text-base font-semibold text-paper"
              >
                F
              </span>
              <span className="font-display text-lg font-semibold tracking-tight text-ink">FileSure</span>
            </a>
            <p className="hidden text-xs text-ink-faint sm:block">Company intelligence from MCA filings</p>
          </div>
          <nav aria-label="Report sections" className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto pb-2">
            {NAV.map((n) => (
              <a
                key={n.id}
                href={`#${n.id}`}
                aria-current={active === n.id ? 'true' : undefined}
                onClick={() => setActive(n.id)}
                className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${
                  active === n.id
                    ? 'bg-forest-700 text-paper'
                    : 'text-ink-soft hover:bg-forest-50 hover:text-forest-700'
                }`}
              >
                {n.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main>
        <OverviewSection intel={intel} />
        <StorySection intel={intel} />
        <FinancialsSection intel={intel} />
        <QualitySection intel={intel} />
        <ExplorerSection intel={intel} />
      </main>
      <footer className="border-t border-line bg-paper-deep/50">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
          <p className="max-w-3xl text-xs leading-relaxed text-ink-faint">
            {intel.source.note} · {intel.process.recordCount} source records · {intel.process.filings.length} logical filings ·{' '}
            {intel.issues.length} data-quality findings. Every figure is normalized to integer rupees and traceable to its source
            filings; FY 2023-24 is reported exactly as filed.
          </p>
          <p className="mt-2 text-xs text-ink-faint">FileSure take-home assessment — intelligence engine and product interface.</p>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>{intel ? <Product intel={intel} /> : <ErrorBoundary>{null}</ErrorBoundary>}</ErrorBoundary>
  );
}
