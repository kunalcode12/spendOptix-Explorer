// The shortlist as a plan: budget split, impressions, combined and unique reach. Pure, so the
// shortlist panel, the PDF and the DOCX all show the same numbers.
import { describeFilters, reachConfidence, whyLine } from "./explain";
import type { Confidence } from "./enums";
import type { Filters, Match } from "./filters";
import { largestRemainder } from "./math";
import { impressionsFor } from "./summary";

export type Allocation = "equal" | "reach";

export interface PlanRow {
  id: string;
  name: string;
  environments: string;
  reach: number;
  mau: number;
  targetShare: number;
  cpm: number;
  floor: number;
  budget: number;
  impressions: number;
  impressionsAtFloor: number;
  confidence: Confidence;
  why: string;
}

export interface Plan {
  filters: string[];
  budget: number | null;
  allocation: Allocation;
  rows: PlanRow[];
  /** Shortlisted properties that are outside the current filters (left out of the totals). */
  outside: string[];
  /** Sum of reach: people who use several properties are counted more than once. */
  combinedReach: number;
  /** Unique people are at least the largest single reach and at most the sum. */
  uniqueMin: number;
  uniqueMax: number;
  impressions: number;
  impressionsAtFloor: number;
}

export function buildPlan(
  shortlistIds: readonly string[],
  matches: readonly Match[],
  names: ReadonlyMap<string, string>,
  f: Filters,
  budget: number | null,
  allocation: Allocation,
): Plan {
  const byId = new Map(matches.map((m) => [m.property.id, m]));
  const inPlan = shortlistIds.map((id) => byId.get(id)).filter((m): m is Match => m !== undefined);
  const outside = shortlistIds.filter((id) => !byId.has(id)).map((id) => names.get(id) ?? id);
  const avgTarget = inPlan.length ? inPlan.reduce((s, m) => s + m.reach.targetShare, 0) / inPlan.length : null;
  const total = budget && budget > 0 ? Math.floor(budget) : 0;
  const weights = inPlan.map((m) => (allocation === "reach" ? m.reach.reach : 1));
  const split = total > 0 && inPlan.length ? largestRemainder(weights, total) : inPlan.map(() => 0);
  const rows: PlanRow[] = inPlan.map((m, i) => {
    const b = split[i]!;
    return {
      id: m.property.id,
      name: m.property.name,
      environments: [...new Set(m.surfaces.map((s) => s.environment.value))].join(", "),
      reach: m.reach.reach,
      mau: m.reach.mau,
      targetShare: m.reach.targetShare,
      cpm: m.reach.lead.cpm.effective,
      floor: m.reach.lead.floor.value,
      budget: b,
      impressions: impressionsFor(b, m.reach.lead.cpm.effective),
      impressionsAtFloor: impressionsFor(b, m.reach.lead.floor.value),
      confidence: reachConfidence(m, f),
      why: whyLine(m, f, avgTarget),
    };
  });
  const reaches = rows.map((r) => r.reach);
  return {
    filters: describeFilters(f),
    budget: total > 0 ? total : null,
    allocation,
    rows,
    outside,
    combinedReach: reaches.reduce((a, b) => a + b, 0),
    uniqueMin: reaches.length ? Math.max(...reaches) : 0,
    uniqueMax: reaches.reduce((a, b) => a + b, 0),
    impressions: rows.reduce((a, r) => a + r.impressions, 0),
    impressionsAtFloor: rows.reduce((a, r) => a + r.impressionsAtFloor, 0),
  };
}
