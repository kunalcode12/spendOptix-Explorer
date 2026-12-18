// The filter engine. Rule 1 of the brief: several values inside one filter combine with OR;
// different filters combine with AND.
//
// Inventory filters split in two kinds:
// - Screen filters (platform, media type, environment, price) must all pass on the SAME screen
//   (CSV row), so JioHotstar's CTV floor can never be mistaken for its mobile floor.
// - Property filters (category, language, affinity, geography) look at the property as a whole.
// Audience filters (gender, age, income) never remove a property: every property has some women
// aged 25–34. They rescale reach instead. Affinity does select properties.
import {
  AFFINITIES,
  AGE_BANDS,
  ATOM_INDEX,
  CATEGORIES,
  ENVIRONMENTS,
  GENDERS,
  HIDDEN_RELEVANCE,
  INCOME_BANDS,
  LANGUAGES,
  MEDIA_TYPES,
  METRO_STATE,
  METROS,
  PLATFORMS,
  STATES,
} from "./enums";
import type {
  Affinity,
  AgeBand,
  AtomId,
  Category,
  Environment,
  Gender,
  IncomeBand,
  Language,
  MediaType,
  Metro,
  Platform,
  State,
} from "./enums";
import { computeReach, leadSurface, placeShareFor, type ReachResult } from "./reach";
import type { Property, Surface } from "./schema";

export type PriceBasis = "floor" | "rate";

export interface Filters {
  platforms: Platform[];
  mediaTypes: MediaType[];
  environments: Environment[];
  metros: Metro[];
  states: State[];
  nationalOnly: boolean;
  categories: Category[];
  languages: Language[];
  priceMin: number | null;
  priceMax: number | null;
  priceBasis: PriceBasis;
  affinities: Affinity[];
  genders: Gender[];
  ages: AgeBand[];
  incomes: IncomeBand[];
  /** Show properties judged foreign-focused or not available in India (hidden by default). */
  showForeign: boolean;
  /** Optional: drop properties whose share of users inside the filters is below this percent. */
  minTargetPct: number | null;
}

export const EMPTY_FILTERS: Filters = Object.freeze({
  platforms: [],
  mediaTypes: [],
  environments: [],
  metros: [],
  states: [],
  nationalOnly: false,
  categories: [],
  languages: [],
  priceMin: null,
  priceMax: null,
  priceBasis: "floor",
  affinities: [],
  genders: [],
  ages: [],
  incomes: [],
  showForeign: false,
  minTargetPct: null,
}) as Filters;

export const emptyFilters = (): Filters => ({
  ...EMPTY_FILTERS,
  platforms: [],
  mediaTypes: [],
  environments: [],
  metros: [],
  states: [],
  categories: [],
  languages: [],
  affinities: [],
  genders: [],
  ages: [],
  incomes: [],
});

/** The brief's test brief, as filters: women 25–34 in metros, Hindi and English, premium video, under ₹250. */
export const TEST_BRIEF_FILTERS: Filters = {
  ...emptyFilters(),
  mediaTypes: ["Video"],
  environments: ["App", "OTT", "CTV"],
  metros: [...METROS],
  languages: ["Hindi", "English"],
  priceMax: 250,
  priceBasis: "floor",
  genders: ["Female"],
  ages: ["25-34"],
};

export const FILTER_KEYS = [
  "platforms",
  "mediaTypes",
  "environments",
  "geography",
  "categories",
  "languages",
  "price",
  "affinities",
  "genders",
  "ages",
  "incomes",
] as const;
export type FilterKey = (typeof FILTER_KEYS)[number];
export const INVENTORY_KEYS: readonly FilterKey[] = [
  "platforms",
  "mediaTypes",
  "environments",
  "geography",
  "categories",
  "languages",
  "price",
];
export const AUDIENCE_KEYS: readonly FilterKey[] = ["affinities", "genders", "ages", "incomes"];

export const FILTER_LABELS: Record<FilterKey, string> = {
  platforms: "Platform",
  mediaTypes: "Media type",
  environments: "Environment",
  geography: "Geography",
  categories: "Content category",
  languages: "Language",
  price: "Floor CPM (₹)",
  affinities: "Affinity",
  genders: "Gender",
  ages: "Age",
  incomes: "Household income",
};

/** The option list of each multi-select filter, in display order. Options never disappear. */
export const FILTER_OPTIONS = {
  platforms: PLATFORMS,
  mediaTypes: MEDIA_TYPES,
  environments: ENVIRONMENTS,
  categories: CATEGORIES,
  languages: LANGUAGES,
  affinities: AFFINITIES,
  genders: GENDERS,
  ages: AGE_BANDS,
  incomes: INCOME_BANDS,
} as const;
export type ListKey = keyof typeof FILTER_OPTIONS;

export function isActive(f: Filters, key: FilterKey): boolean {
  switch (key) {
    case "geography":
      return f.metros.length > 0 || f.states.length > 0 || f.nationalOnly;
    case "price":
      return f.priceMin !== null || f.priceMax !== null;
    default:
      return f[key].length > 0;
  }
}

export const activeCount = (f: Filters): number => FILTER_KEYS.filter((k) => isActive(f, k)).length;

export function clearKey(f: Filters, key: FilterKey): Filters {
  switch (key) {
    case "geography":
      return { ...f, metros: [], states: [], nationalOnly: false };
    case "price":
      return { ...f, priceMin: null, priceMax: null };
    default:
      return { ...f, [key]: [] };
  }
}

/** Clear all: every filter back to empty. Visibility of hidden properties is a view setting and stays. */
export const clearAll = (f: Filters): Filters => ({ ...emptyFilters(), showForeign: f.showForeign });

const intersects = <T>(a: readonly T[], b: readonly T[]): boolean => a.some((x) => b.includes(x));

/** Geography atoms selected by the place filter, or null for all of India. */
export function selectedAtoms(f: Pick<Filters, "metros" | "states">): Set<number> | null {
  if (f.metros.length === 0 && f.states.length === 0) return null;
  const out = new Set<number>();
  for (const m of f.metros) out.add(ATOM_INDEX.get(`m:${m}` as AtomId)!);
  for (const s of f.states) {
    out.add(ATOM_INDEX.get(`s:${s}` as AtomId)!);
    for (const m of METROS) if (METRO_STATE[m] === s) out.add(ATOM_INDEX.get(`m:${m}` as AtomId)!);
  }
  return out;
}

/** States touched by the place filter (a metro counts for its state), for the home-market rule. */
export function selectedStates(f: Pick<Filters, "metros" | "states">): State[] {
  const set = new Set<State>(f.states);
  for (const m of f.metros) set.add(METRO_STATE[m]);
  return STATES.filter((s) => set.has(s));
}

export function priceOf(s: Surface, basis: PriceBasis): number {
  return basis === "floor" ? s.floor.value : s.cpm.effective;
}

export function surfacePasses(s: Surface, f: Filters): boolean {
  if (f.platforms.length && !intersects(s.platforms.value, f.platforms)) return false;
  if (f.mediaTypes.length && !intersects(s.mediaTypes.value, f.mediaTypes)) return false;
  if (f.environments.length && !f.environments.includes(s.environment.value)) return false;
  const price = priceOf(s, f.priceBasis);
  if (f.priceMin !== null && price < f.priceMin) return false;
  if (f.priceMax !== null && price > f.priceMax) return false;
  return true;
}

export const isHiddenByDefault = (p: Property): boolean => HIDDEN_RELEVANCE.includes(p.relevance.value);

/** Minimum estimated share of users in the selected places for a regional property to match. */
export const GEO_MATCH_MIN_SHARE = 0.01;

/** Share of a property's users (all languages) living in the selected atoms, as seen from its lead screen. */
export function placeShare(p: Property, atoms: ReadonlySet<number> | null, surfaces: readonly Surface[] = p.surfaces): number {
  return placeShareFor(p, atoms, leadSurface(surfaces).metroSkew.value);
}

/**
 * Geography is targeting, not a census: a national property serves every place, a regional one
 * matches its home states, or any place holding at least 1% of its users. An unknown footprint
 * cannot be excluded by place, but fails "National footprint only".
 */
function geographyPasses(p: Property, f: Filters, atoms: ReadonlySet<number> | null, surfaces: readonly Surface[]): boolean {
  const fp = p.footprint.value;
  if (f.nationalOnly && !fp.national) return false;
  if (!atoms) return true;
  if (fp.national || fp.unknown) return true;
  if (intersects(fp.states, selectedStates(f))) return true;
  return placeShare(p, atoms, surfaces) >= GEO_MATCH_MIN_SHARE;
}

export interface Match {
  property: Property;
  surfaces: Surface[];
  reach: ReachResult;
}

/** The property-level checks, without reach. Returns the matching screens, or null. */
export function matchingSurfaces(p: Property, f: Filters, atoms = selectedAtoms(f)): Surface[] | null {
  if (!f.showForeign && isHiddenByDefault(p)) return null;
  if (f.categories.length && !intersects(p.categories.map((c) => c.category), f.categories)) return null;
  if (f.languages.length && !intersects(p.languages.map((l) => l.language), f.languages)) return null;
  if (f.affinities.length && !intersects(p.affinities.map((a) => a.affinity), f.affinities)) return null;
  const surfaces = p.surfaces.filter((s) => surfacePasses(s, f));
  if (surfaces.length === 0) return null;
  if (!geographyPasses(p, f, atoms, surfaces)) return null;
  return surfaces;
}

export function matchProperty(p: Property, f: Filters, atoms = selectedAtoms(f)): Match | null {
  const surfaces = matchingSurfaces(p, f, atoms);
  if (!surfaces) return null;
  const reach = computeReach(p, surfaces, {
    languages: f.languages,
    atoms,
    genders: f.genders,
    ages: f.ages,
    incomes: f.incomes,
  });
  if (f.minTargetPct !== null && reach.targetShare * 100 < f.minTargetPct) return null;
  return { property: p, surfaces, reach };
}

export function runFilters(properties: readonly Property[], f: Filters): Match[] {
  const atoms = selectedAtoms(f);
  const out: Match[] = [];
  for (const p of properties) {
    const m = matchProperty(p, f, atoms);
    if (m) out.push(m);
  }
  return out;
}

export const countMatches = (properties: readonly Property[], f: Filters): number => {
  if (f.minTargetPct !== null) return runFilters(properties, f).length;
  const atoms = selectedAtoms(f);
  return properties.reduce((n, p) => n + (matchingSurfaces(p, f, atoms) ? 1 : 0), 0);
};

/**
 * Facet counts: for each option, how many properties would match if that option were the only
 * value of its filter, with every other filter as it is. Every option stays selectable at 0.
 */
export function optionCounts(properties: readonly Property[], f: Filters): Record<ListKey, Record<string, number>> {
  const out = {} as Record<ListKey, Record<string, number>>;
  for (const key of Object.keys(FILTER_OPTIONS) as ListKey[]) {
    const counts: Record<string, number> = {};
    for (const option of FILTER_OPTIONS[key]) {
      counts[option] = countMatches(properties, { ...f, [key]: [option] });
    }
    out[key] = counts;
  }
  return out;
}

export function placeCounts(properties: readonly Property[], f: Filters) {
  const metros: Record<string, number> = {};
  const states: Record<string, number> = {};
  for (const m of METROS) metros[m] = countMatches(properties, { ...f, metros: [m], states: [] });
  for (const s of STATES) states[s] = countMatches(properties, { ...f, metros: [], states: [s] });
  return {
    metros,
    states,
    allMetros: countMatches(properties, { ...f, metros: [...METROS], states: [] }),
    nationalOnly: countMatches(properties, { ...f, nationalOnly: true }),
  };
}

export interface Relaxation {
  key: FilterKey | "minTarget";
  label: string;
  count: number;
  next: Filters;
}

/** For the empty state: how many results each single change would bring back. Best first. */
export function relaxations(properties: readonly Property[], f: Filters): Relaxation[] {
  const out: Relaxation[] = [];
  for (const key of FILTER_KEYS) {
    if (!isActive(f, key)) continue;
    const next = clearKey(f, key);
    out.push({ key, label: `Remove ${FILTER_LABELS[key]}`, count: countMatches(properties, next), next });
  }
  if (f.priceMax !== null) {
    // The smallest higher price ceiling that brings at least one property back.
    const prices = new Set<number>();
    for (const p of properties) for (const s of p.surfaces) prices.add(priceOf(s, f.priceBasis));
    const sorted = [...prices].filter((x) => x > f.priceMax!).sort((a, b) => a - b);
    for (const ceiling of sorted) {
      const next = { ...f, priceMax: ceiling };
      const count = countMatches(properties, next);
      if (count > 0) {
        out.push({ key: "price", label: `Raise the ${f.priceBasis === "floor" ? "floor" : "CPM"} ceiling to ₹${ceiling}`, count, next });
        break;
      }
    }
  }
  if (f.minTargetPct !== null) {
    const next = { ...f, minTargetPct: null };
    out.push({ key: "minTarget", label: "Remove the minimum target share", count: countMatches(properties, next), next });
  }
  return out.filter((r) => r.count > 0).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

/** Properties hidden only because they are foreign-focused. Shown as the "n hidden · show" chip. */
export function hiddenForeignCount(properties: readonly Property[], f: Filters): number {
  if (f.showForeign) return 0;
  return countMatches(properties, { ...f, showForeign: true }) - countMatches(properties, f);
}
