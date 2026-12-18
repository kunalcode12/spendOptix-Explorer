// Sorting (rule 5): every numeric column, including every audience share. Ties fall back to the
// property name so the order never flickers.
import { AGE_BANDS, AGE_LABELS, GENDERS, INCOME_BANDS } from "./enums";
import type { AgeBand, Gender, IncomeBand } from "./enums";
import type { Match } from "./filters";

export type SortKey =
  | "reach"
  | "mau"
  | "target"
  | "cpm"
  | "floor"
  | "name"
  | `gender:${Gender}`
  | `age:${AgeBand}`
  | `income:${IncomeBand}`;
export type SortDir = "asc" | "desc";
export interface SortState {
  key: SortKey;
  dir: SortDir;
}
export const DEFAULT_SORT: SortState = { key: "reach", dir: "desc" };

export interface SortOption {
  key: SortKey;
  label: string;
  group: "Reach and price" | "Gender share" | "Age share" | "Income share";
}

export const SORT_OPTIONS: readonly SortOption[] = [
  { key: "reach", label: "Reach in filters", group: "Reach and price" },
  { key: "target", label: "Target % (share of users in filters)", group: "Reach and price" },
  { key: "mau", label: "India MAU", group: "Reach and price" },
  { key: "cpm", label: "CPM (₹)", group: "Reach and price" },
  { key: "floor", label: "Floor CPM (₹)", group: "Reach and price" },
  { key: "name", label: "Property name", group: "Reach and price" },
  ...GENDERS.map((g) => ({ key: `gender:${g}` as const, label: `${g} %`, group: "Gender share" as const })),
  ...AGE_BANDS.map((a) => ({ key: `age:${a}` as const, label: `Age ${AGE_LABELS[a]} %`, group: "Age share" as const })),
  ...INCOME_BANDS.map((i) => ({ key: `income:${i}` as const, label: `${i} income %`, group: "Income share" as const })),
];

export const SORT_KEYS: readonly SortKey[] = SORT_OPTIONS.map((o) => o.key);
export const isSortKey = (v: string): v is SortKey => (SORT_KEYS as readonly string[]).includes(v);

/** The value a row is sorted by. Audience shares are of the users in the current place filter. */
export function sortValue(m: Match, key: SortKey): number | string {
  const p = m.property;
  switch (key) {
    case "reach":
      return m.reach.reach;
    case "mau":
      return m.reach.mau;
    case "target":
      return m.reach.targetShare;
    case "cpm":
      return m.reach.lead.cpm.effective;
    case "floor":
      return m.reach.lead.floor.value;
    case "name":
      return p.name.toLowerCase();
  }
  const [kind, band] = key.split(":") as [string, string];
  if (kind === "gender") return p.audience.gender.pct[GENDERS.indexOf(band as Gender)]!;
  if (kind === "age") return p.audience.age.pct[AGE_BANDS.indexOf(band as AgeBand)]!;
  return m.reach.incomeMix[INCOME_BANDS.indexOf(band as IncomeBand)]! * 100;
}

export function sortMatches(matches: readonly Match[], s: SortState): Match[] {
  const sign = s.dir === "asc" ? 1 : -1;
  return [...matches].sort((a, b) => {
    const va = sortValue(a, s.key);
    const vb = sortValue(b, s.key);
    const c = typeof va === "string" ? va.localeCompare(vb as string) : va - (vb as number);
    if (c !== 0) return sign * c;
    return a.property.name.localeCompare(b.property.name);
  });
}
