// The summary bar (rule 4): a true match count and the average CPM of the current results.
import type { Match } from "./filters";

export interface Summary {
  count: number;
  /** Mean of the CPM column: each property's lead screen, outlier-capped. Null when empty. */
  avgCpm: number | null;
  avgFloor: number | null;
  /** Sum of reach in filters across results. People can use several properties, so it may overlap. */
  combinedReach: number;
}

export function summarize(matches: readonly Match[]): Summary {
  const n = matches.length;
  if (n === 0) return { count: 0, avgCpm: null, avgFloor: null, combinedReach: 0 };
  let cpm = 0;
  let floor = 0;
  let reach = 0;
  for (const m of matches) {
    cpm += m.reach.lead.cpm.effective;
    floor += m.reach.lead.floor.value;
    reach += m.reach.reach;
  }
  return { count: n, avgCpm: cpm / n, avgFloor: floor / n, combinedReach: reach };
}

/** Budget estimator: impressions a budget buys at a CPM. Impressions are not people. */
export const impressionsFor = (budgetInr: number, cpmInr: number): number =>
  cpmInr > 0 && budgetInr > 0 ? Math.floor((budgetInr / cpmInr) * 1000) : 0;

/**
 * Unique reach of several properties under random duplication (Sainsbury): each property's
 * audience is an independent random draw from the same universe U. Low confidence by design.
 */
export function dedupReach(reaches: readonly number[], universe: number): number {
  if (universe <= 0 || reaches.length === 0) return 0;
  let missProduct = 1;
  for (const r of reaches) missProduct *= 1 - Math.min(r, universe) / universe;
  return Math.round(universe * (1 - missProduct));
}
