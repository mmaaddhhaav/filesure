import { processFilings } from '../pipeline/index';
import { buildMetrics } from './metrics';
import type { IntelMetrics } from './metrics';
import { buildQualityIssues, stitchFlags } from './quality';
import type { QualityIssue } from './quality';
import { buildStory } from './story';
import type { StoryEvent } from './story';
import { buildOverview } from './overview';
import type { CompanyOverview } from './overview';
import type { ProcessResult } from '../types';

/**
 * Intelligence entry point: source JSON → CompanyIntel.
 * Pure, deterministic, deeply frozen. The UI consumes this object only.
 */
export interface CompanyIntel {
  source: { company: string; note: string };
  process: ProcessResult;
  metrics: IntelMetrics;
  issues: QualityIssue[];
  story: StoryEvent[];
  overview: CompanyOverview;
}

function freezeDeep<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) freezeDeep(v);
  }
  return value;
}

/**
 * Freezes the derived intelligence layers only. The pipeline already froze its
 * derived layers; `process.sourceRecords` (the original JSON objects) must
 * remain unfrozen and unmutated — see the pipeline's freeze policy.
 */
function freezeIntel(intel: CompanyIntel): CompanyIntel {
  Object.freeze(intel);
  freezeDeep(intel.source);
  freezeDeep(intel.metrics);
  Object.freeze(intel.issues);
  freezeDeep(intel.issues);
  Object.freeze(intel.story);
  freezeDeep(intel.story);
  Object.freeze(intel.overview);
  freezeDeep(intel.overview);
  return intel;
}

export function buildIntel(input: unknown): CompanyIntel {
  const process = processFilings(input);
  const metrics = buildMetrics(process);
  const issues = buildQualityIssues(process, metrics);
  stitchFlags(metrics, issues); // FY points now carry their issue ids
  const story = buildStory(process, metrics, issues);
  const overview = buildOverview(process, metrics, issues);
  return freezeIntel({
    source: process.source,
    process,
    metrics,
    issues,
    story,
    overview,
  });
}

/** Issue id → issue lookup for UI cross-references. */
export function issuesById(intel: CompanyIntel): Map<string, QualityIssue> {
  return new Map(intel.issues.map((i) => [i.id, i]));
}
