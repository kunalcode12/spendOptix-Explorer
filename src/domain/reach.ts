// Reach model: how many of a property's monthly users fall inside the current filters.
//
//   reach = M × Σ_{ℓ∈L} w_ℓ × Σ_{g∈G} P(g | ℓ) × P(income ∈ S_i | g is metro or not)
//             × P(gender ∈ S_g) × P(age ∈ S_a)
//
// M is the largest MAU among the property's screens that pass the inventory filters (screens are
// never added: the same people use several). OR inside a filter adds segments; AND across filters
// multiplies shares, which assumes gender, age and income are independent of each other and of
// language. Income is the one exception: metro users skew richer, so income is applied per place.
import { AGE_BANDS, ATOMS, GENDERS, INCOME_BANDS, LANGUAGE_KEYS, METROS } from "./enums";
import type { AgeBand, Gender, IncomeBand, Language, LanguageKey } from "./enums";
import { largestRemainder } from "./math";
import type { Property, Surface } from "./schema";

export interface ReachQuery {
  /** Empty = every language. */
  languages: readonly Language[];
  /** Selected geography atom indices; null = all of India. */
  atoms: ReadonlySet<number> | null;
  genders: readonly Gender[];
  ages: readonly AgeBand[];
  incomes: readonly IncomeBand[];
}

export interface WaterfallStep {
  key: "mau" | "language" | "geography" | "gender" | "age" | "income";
  label: string;
  factor: number;
  value: number;
}

export interface ReachResult {
  /** Largest MAU among matching screens. */
  mau: number;
  lead: Surface;
  langShare: number;
  /** Share of the selected-language users who live in the selected places. */
  geoShare: number;
  /** Users inside the inventory, language and place filters, before any audience filter. */
  base: number;
  genderShare: number;
  /** Includes the adult share when an age filter is on and the property has under-18 users. */
  ageShare: number;
  adultShare: number;
  incomeShare: number;
  /** Income mix of the users in the selected places (fractions adding to 1). */
  incomeMix: number[];
  raw: number;
  /** Whole users, never below 1. */
  reach: number;
  targetShare: number;
  /** Reach in each metro (same order as METROS) and in the rest of India; adds to `reach`. */
  metro: number[];
  rest: number;
  steps: WaterfallStep[];
}

const METRO_COUNT = METROS.length;

/** The screen whose MAU stands for the property: largest MAU, then cheaper effective CPM, then CSV order. */
export function leadSurface(surfaces: readonly Surface[]): Surface {
  if (surfaces.length === 0) throw new Error("leadSurface: no surfaces");
  return [...surfaces].sort(
    (a, b) => b.mau.value - a.mau.value || a.cpm.effective - b.cpm.effective || a.csvRow - b.csvRow,
  )[0]!;
}

/** India MAU of a property: its largest screen. */
export const propertyMau = (p: Property): number => Math.max(...p.surfaces.map((s) => s.mau.value));

function bandShare<T extends string>(all: readonly T[], pct: readonly number[], selected: readonly T[]): number {
  if (selected.length === 0) return 1;
  let s = 0;
  all.forEach((band, i) => {
    if (selected.includes(band)) s += pct[i]! / 100;
  });
  return s;
}

function mixShare(mix: readonly number[], selected: readonly IncomeBand[]): number {
  if (selected.length === 0) return 1;
  let s = 0;
  INCOME_BANDS.forEach((band, i) => {
    if (selected.includes(band)) s += mix[i]!;
  });
  return s;
}

/** Language keys counted for a query: the selected ones the property has, or all of its mix. */
export function languageKeysFor(p: Property, languages: readonly Language[]): LanguageKey[] {
  const shares = p.audience.languageMix.shares;
  const keys = LANGUAGE_KEYS.filter((k) => (shares[k] ?? 0) > 0);
  if (languages.length === 0) return keys;
  return keys.filter((k) => (languages as readonly string[]).includes(k));
}

/**
 * Metro skew of a screen. A language's place distribution P(a) becomes P(a)·k / (1 + (k−1)·m) in a metro
 * and P(a) / (1 + (k−1)·m) elsewhere, where m is that language's metro share: the odds of being in a metro
 * are multiplied by k and the distribution still adds up to 1. Returns [metro factor, rest factor].
 */
export function skewFactors(dist: readonly number[], k: number): [number, number] {
  // Stored shares are rounded, so divide by their actual total: an unfiltered query then returns MAU exactly.
  let m = 0;
  let t = 0;
  for (let a = 0; a < dist.length; a++) {
    t += dist[a]!;
    if (a < METRO_COUNT) m += dist[a]!;
  }
  if (t <= 0) return [0, 0];
  const denom = 1 + (k - 1) * (m / t);
  return [k / denom / t, 1 / denom / t];
}

/** Sum of a property's language shares (1 up to rounding). */
const mixTotal = (p: Property): number => {
  let w = 0;
  for (const key of LANGUAGE_KEYS) w += p.audience.languageMix.shares[key] ?? 0;
  return w;
};

/** Share of a property's users (all languages) in the given atoms, for a screen with metro skew k. */
export function placeShareFor(p: Property, atoms: ReadonlySet<number> | null, k: number): number {
  if (!atoms) return 1;
  const W = mixTotal(p);
  let s = 0;
  for (const key of LANGUAGE_KEYS) {
    const w = (p.audience.languageMix.shares[key] ?? 0) / W;
    const dist = p.audience.geo.byLanguage[key];
    if (!dist || w === 0) continue;
    const [fm, fo] = skewFactors(dist, k);
    for (const a of atoms) s += w * dist[a]! * (a < METRO_COUNT ? fm : fo);
  }
  return s;
}

export function computeReach(p: Property, surfaces: readonly Surface[], q: ReachQuery): ReachResult {
  const lead = leadSurface(surfaces);
  const M = lead.mau.value;
  const k = lead.metroSkew.value;
  const { languageMix, geo, gender, age, income, under18 } = p.audience;
  const W = mixTotal(p);

  const keys = languageKeysFor(p, q.languages);
  const langShare = q.languages.length === 0 ? 1 : keys.reduce((a, key) => a + (languageMix.shares[key] ?? 0), 0) / W;

  const incM = mixShare(income.metro, q.incomes);
  const incN = mixShare(income.nonMetro, q.incomes);
  const genderShare = bandShare(GENDERS, gender.pct, q.genders);
  const adultShare = q.ages.length > 0 && under18 ? 1 - under18.share : 1;
  const ageShare = bandShare(AGE_BANDS, age.pct, q.ages) * adultShare;

  // Walk every atom once: place share, income-weighted place share, and per-metro contributions.
  let placeW = 0; // Σ_ℓ w_ℓ Σ_{g∈G} P(g|ℓ)
  let incomeW = 0; // same, weighted by the income share of metro vs non-metro users
  const mixW = new Array<number>(INCOME_BANDS.length).fill(0);
  const metroW = new Array<number>(METRO_COUNT).fill(0);
  for (const key of keys) {
    const w = (languageMix.shares[key] ?? 0) / W;
    const dist = geo.byLanguage[key];
    if (!dist || w === 0) continue;
    const [fm, fo] = skewFactors(dist, k);
    for (let a = 0; a < ATOMS.length; a++) {
      if (q.atoms && !q.atoms.has(a)) continue;
      const isMetro = a < METRO_COUNT;
      const share = w * dist[a]! * (isMetro ? fm : fo);
      if (share === 0) continue;
      placeW += share;
      incomeW += share * (isMetro ? incM : incN);
      const mix = isMetro ? income.metro : income.nonMetro;
      for (let b = 0; b < mixW.length; b++) mixW[b]! += share * mix[b]!;
      if (isMetro) metroW[a]! += share * incM;
    }
  }

  const geoShare = langShare > 0 ? placeW / langShare : 0;
  const incomeShare = placeW > 0 ? incomeW / placeW : 0;
  const incomeMix = placeW > 0 ? mixW.map((x) => x / placeW) : [...income.nonMetro];
  const base = M * langShare * geoShare;
  const raw = M * incomeW * genderShare * ageShare;
  const reach = Math.max(1, Math.round(raw));

  // Split the whole-number reach across the 8 metros and the rest of India so the bar adds up.
  const metroRaw = metroW.map((x) => M * x * genderShare * ageShare);
  const restRaw = Math.max(0, raw - metroRaw.reduce((s, x) => s + x, 0));
  const parts = largestRemainder([...metroRaw, restRaw], reach);
  const metro = parts.slice(0, METRO_COUNT);
  const rest = parts[METRO_COUNT]!;

  const steps: WaterfallStep[] = [{ key: "mau", label: "India MAU (largest matching screen)", factor: 1, value: M }];
  let running = M;
  const push = (key: WaterfallStep["key"], label: string, factor: number) => {
    running *= factor;
    steps.push({ key, label, factor, value: running });
  };
  if (q.languages.length > 0) push("language", "Language", langShare);
  if (q.atoms) push("geography", "Geography", geoShare);
  if (q.genders.length > 0) push("gender", "Gender", genderShare);
  if (q.ages.length > 0) push("age", adultShare < 1 ? "Age (adults only)" : "Age", ageShare);
  if (q.incomes.length > 0) push("income", "Household income", incomeShare);

  return {
    mau: M,
    lead,
    langShare,
    geoShare,
    base,
    genderShare,
    ageShare,
    adultShare,
    incomeShare,
    incomeMix,
    raw,
    reach,
    targetShare: reach / M,
    metro,
    rest,
    steps,
  };
}

/** Whole-number counts for a split, adding up to `total` (the drawer's "of 2.6M" counts). */
export const splitCounts = (pct: readonly number[], total: number): number[] => largestRemainder(pct, total);
