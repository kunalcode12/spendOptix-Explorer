// Shareable URL state: the applied filters, sort and open property live in the query string.
// Decoding is strict: unknown values are dropped, numbers are range-checked.
import {
  AFFINITIES,
  AGE_BANDS,
  CATEGORIES,
  ENVIRONMENTS,
  GENDERS,
  INCOME_BANDS,
  LANGUAGES,
  MEDIA_TYPES,
  METROS,
  PLATFORMS,
  STATES,
} from "./enums";
import { emptyFilters, type Filters } from "./filters";
import { DEFAULT_SORT, isSortKey, type SortState } from "./sort";

const LISTS = {
  pl: ["platforms", PLATFORMS],
  mt: ["mediaTypes", MEDIA_TYPES],
  env: ["environments", ENVIRONMENTS],
  metro: ["metros", METROS],
  st: ["states", STATES],
  cat: ["categories", CATEGORIES],
  lang: ["languages", LANGUAGES],
  aff: ["affinities", AFFINITIES],
  g: ["genders", GENDERS],
  age: ["ages", AGE_BANDS],
  inc: ["incomes", INCOME_BANDS],
} as const;

export interface UrlState {
  filters: Filters;
  sort: SortState;
  open: string | null;
}

export function encodeState(s: UrlState): string {
  const q = new URLSearchParams();
  for (const [param, [key, all]] of Object.entries(LISTS)) {
    const values = s.filters[key] as readonly string[];
    if (values.length === 0) continue;
    q.set(param, values.length === all.length && param === "metro" ? "all" : values.join(","));
  }
  if (s.filters.nationalOnly) q.set("nat", "1");
  if (s.filters.priceMin !== null) q.set("pmin", String(s.filters.priceMin));
  if (s.filters.priceMax !== null) q.set("pmax", String(s.filters.priceMax));
  if (s.filters.priceBasis !== "floor") q.set("pb", s.filters.priceBasis);
  if (s.filters.showForeign) q.set("fx", "1");
  if (s.filters.minTargetPct !== null) q.set("mts", String(s.filters.minTargetPct));
  if (s.sort.key !== DEFAULT_SORT.key || s.sort.dir !== DEFAULT_SORT.dir) {
    q.set("sort", s.sort.key);
    q.set("dir", s.sort.dir);
  }
  if (s.open) q.set("p", s.open);
  return q.toString();
}

const price = (v: string | null): number | null => {
  if (v === null || !/^\d{1,5}$/.test(v)) return null;
  return Number(v);
};

export function decodeState(search: string): UrlState {
  const q = new URLSearchParams(search);
  const f = emptyFilters();
  for (const [param, [key, all]] of Object.entries(LISTS)) {
    const raw = q.get(param);
    if (!raw) continue;
    const wanted = raw === "all" ? [...all] : raw.split(",").map((x) => x.trim());
    const values = (all as readonly string[]).filter((v) => wanted.includes(v));
    (f as unknown as Record<string, string[]>)[key] = values;
  }
  f.nationalOnly = q.get("nat") === "1";
  f.priceMin = price(q.get("pmin"));
  f.priceMax = price(q.get("pmax"));
  f.priceBasis = q.get("pb") === "rate" ? "rate" : "floor";
  f.showForeign = q.get("fx") === "1";
  const mts = price(q.get("mts"));
  f.minTargetPct = mts !== null && mts <= 100 ? mts : null;
  const key = q.get("sort");
  const sort: SortState =
    key && isSortKey(key) ? { key, dir: q.get("dir") === "asc" ? "asc" : "desc" } : { ...DEFAULT_SORT };
  const open = q.get("p");
  return { filters: f, sort, open: open && /^[a-z0-9-]{1,60}$/.test(open) ? open : null };
}
