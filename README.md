# FileSure — Company Story Intelligence

A take-home product for **FileSure** (filesure.in): it turns a raw set of MCA-style company
filings into an interactive, chronological and financially accurate company story that a
reader with no accounting background can understand in a few minutes — while making every
data-quality problem visible instead of hidden.

The demonstration dataset is **Tarangini Packaging Private Limited** — a fictional company
whose filings deliberately contain duplicate IDs, mixed units (rupees / lakhs / crores),
revised accounts, a missing financial year, non-ISO dates, a chronological inversion and an
unusual revenue movement.

---

## Product

Five sections, one page, fully responsive (375 px → 1440 px):

| Section | What it does |
|---|---|
| **Company Overview** | Hero snapshot, KPI cards with terminology tooltips, executive summary where every claim carries its source filing IDs, key findings, board tenures, capital events, parsing-integrity strip |
| **Company Story** | Chronological timeline built only from filed events, with gap markers for missing years and amber links into the data-quality register |
| **Financial Intelligence** | Revenue/profit bars + margin line with annotations for the missing year, the revised year and the flagged movement; hypothetical-comparison toggle; year-by-year cards showing as-filed values next to normalized values |
| **Data Quality Intelligence** | The full register of nine findings — what happened, which filings, how FileSure handled it, what to verify — filterable by severity, with cross-links into the chart and explorer |
| **Filing Explorer** | Searchable/filterable list of all 18 logical filings, each expandable to show the normalized record **next to the verbatim original JSON**, including duplicate variants and revision links |

### Non-negotiable data rules (enforced in code and tests)

1. Never invent financial figures — every number is computed from filings and carries `sourceIds`.
2. Never silently discard problematic records — parse failures and rejected records are preserved.
3. Never confuse rupees, lakhs and crores — amounts normalize to integer rupees with the as-filed value retained.
4. Missing data is never zero — FY 2020-21 renders as an explicit gap; `null` is structural.
5. Revised accounts (S1171) supersede originals for headline metrics; originals stay linked and inspectable.
6. Original filings remain auditable — the Explorer shows the verbatim source JSON.
7. Calculations are deterministic and tested (80 tests; golden values verified by exact rational arithmetic).
8. Data processing is fully separated from UI components.
9. Every narrative claim references its source filings.
10. Nothing is labelled fraud; the FY 2023-24 movement is presented **exactly as filed (₹8.91 lakh)** with the ₹8.91-crore reading available only as an explicitly-labelled hypothetical.

---

## Architecture

```
src/
├── data/filings.json            ← verbatim source (never modified, never frozen)
├── lib/
│   ├── types.ts                 ← ProcessResult / NormalizedFiling / ParseIssue models
│   ├── format.ts                ← ₹ Indian grouping, compact L/Cr, %, dates (tested)
│   ├── uiBus.ts                 ← window-event bus for cross-section navigation
│   ├── pipeline/                ← pure data processing (Stage 2)
│   │   ├── validate.ts          ← Zod discriminated union on `form` (8 forms)
│   │   ├── dates.ts             ← ISO + DD/MM/YYYY parsing, ambiguity flag, FY (Apr–Mar)
│   │   ├── units.ts             ← toMoney → integer INR (float-drift safe)
│   │   ├── dedupe.ts            ← duplicate grouping/collapse (identity over ORIGINALS)
│   │   ├── revisions.ts         ← latest-filed-wins with "Revised" tiebreak
│   │   └── index.ts             ← processFilings(): validate → normalize → dedupe → revisions
│   └── intel/                   ← intelligence layer (Stage 3)
│       ├── metrics.ts           ← FY series (gaps, growth, margins, CAGR, capital, hypothetical)
│       ├── quality.ts           ← the nine detectors Q1–Q9 (deterministic, thresholds as constants)
│       ├── story.ts             ← timeline events + milestone narratives
│       ├── overview.ts          ← sourced executive summary, tenures, key findings
│       └── index.ts             ← buildIntel(): single pure entry point, selectively frozen
├── components/                  ← primitives (tooltips, cards, badges) + Recharts wrapper
├── sections/                    ← the five product sections (presentation only)
└── App.tsx                      ← shell: sticky nav, scroll-spy, error boundary, footer
```

**Data flow:** `filings.json → buildIntel() → CompanyIntel (immutable, deeply typed) → sections`.
The UI never computes financial values; it only renders engine output and formats it.

**Freeze policy:** derived layers (parsed copies, normalized filings, metrics, story,
issues) are deeply frozen for immutability. The original source records are deliberately
**never frozen and never mutated** — they are preserved exactly as received, and all
processing runs on separate Zod-parsed copies. Tests assert this.

**No backend:** the source of truth is one static JSON file with no write path; a server
would add a deploy surface without any integrity benefit. The JSON ships as an imported
asset, so "the original JSON is the source of truth" holds literally.

---

## Technologies

- **React 19** + **TypeScript** (strict) + **Vite**
- **Tailwind CSS v4** (CSS-first `@theme` design tokens)
- **Recharts** (composed chart, annotations) · **Lucide React** (icons)
- **Zod** (boundary validation) · **Vitest** (80 tests) · self-hosted variable fonts (Inter, Fraunces)

## Getting started

Requires Node 20+.

```bash
npm ci             # recommended — reproducible fresh install from package-lock.json
                   # (use `npm install` only when intentionally adding/updating dependencies)
npm run dev        # local dev server
npm test           # run all 80 tests once
npm run test:watch # watch mode
npm run build      # tsc --noEmit + production bundle into dist/
npm run preview    # serve the production build
```

## Data handling

- **Units:** `rupees ×1`, `lakhs ×100,000`, `crores ×10,000,000` → integer rupees (rounding is
  exact at these magnitudes and neutralises IEEE-754 drift, e.g. `4.1 × 100,000 → 409,999.999…`).
- **Dates:** ISO `YYYY-MM-DD` and Indian `DD/MM/YYYY`; ambiguous values parse day-first **and
  carry an `ambiguous` flag**; impossible dates are rejected, never reinterpreted. Financial
  years are April–March; labels like `2016-18` are rejected.
- **Duplicates:** same ID + identical content modulo date serialization → one logical filing
  (ISO-dated record canonical); differing content → kept separate and flagged.
- **Revisions:** latest-filed wins for headline metrics; `note: "Revised"` breaks date ties;
  the original stays linked via `supersedes`/`supersededBy`.
- **Parse layer vs quality layer:** `parseIssues` covers structural problems only. The nine
  business-level findings are computed separately — zero parse errors does *not* mean zero
  inconsistencies.

### The nine data-quality findings (this dataset)

| ID | Severity | Finding |
|---|---|---|
| Q1 | warning | `S1081` appears twice (identical modulo date format) → collapsed, both raws retained |
| Q2 | info | `29/10/2019` DD/MM/YYYY serialization → parsed day-first, original preserved |
| Q3 | info | Three unit systems across accounts records (1 rupees / 8 lakhs / 1 crores by record) |
| Q4 | info | `S1171` revises `S1166` (revenue +2.48%, profit −5.40%) → revised basis for metrics |
| Q5 | warning | No accounts for FY 2020-21 → explicit gap, growth labelled as a 2-year span |
| Q6 | warning | FY 2023-24 revenue −98.60% then +12,521.77% rebound, margin flat — shown as filed, hypothetical crores reading available |
| Q7 | warning | "The recorded repayment filing predates the recorded loan registration filing." (S1190 before S1102 by 204 days) |
| Q8 | info | `S1129` filed 287 days after FY end vs the 213-day typical lag |
| Q9 | info | Annual returns present for only 3 of 9 financial years |

## Testing

`npm test` runs 80 Vitest tests across 8 files:

- **units** — conversion correctness + float-drift regressions (S1042 profit, S1266 revenue)
- **dates** — formats, ambiguity flagging, rejections, FY boundaries, gap detection
- **validate** — verbatim dataset acceptance, missing-unit rejection, unknown forms, type corruption
- **dedupe** — S1081 collapse, non-identical same-ID handling, unknown-field participation
- **revisions** — authority resolution, tie-breaks, chains
- **process (integration)** — 19→18 collapse, unit recount (record vs logical levels), traceability of
  every filing to its source record, purity (input never mutated), **originals never frozen**
- **intel** — the full series against exact-arithmetic values, all nine findings (including the
  verbatim Q7 wording and a no-"fraud" assertion), story ordering/merging, summary claim tracing
- **format** — Indian grouping, compact magnitudes, percentages, dates

## Known limitations

- **Static dataset:** data ships with the bundle; there is no loading state because there is
  nothing to load asynchronously (error and empty states exist and are reachable).
- **Bundle size:** ~823 kB raw / ~239 kB gzipped, dominated by Recharts. Acceptable for an
  assessment; a production build would code-split the chart module.
- **Capital metrics are a floor:** only capital events present in filings are summed
  (₹46.00 L); unfiled capital would not appear, and share counts beyond the allotment are unknown.
- **CAGR is quoted with a caveat:** the FY 2023-24 anomaly distorts long-run growth; the UI
  says so next to the number.
- **Tooltip bubbles** re-align to avoid viewport edges but can still clip if a tooltip would
  need to be wider than the screen (labels are short by design).
- The dataset is fictional by design (`"This company and every figure are made up."`), so
  "current" company state is never claimed — only what filings record, as of the latest filing.
