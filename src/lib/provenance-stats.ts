// Confidence and status counts across every labelled value in the dataset (quality page), and how
// many values each rule produced (methodology page).
import type { Confidence, Status } from "@/domain/enums";
import type { Property, Provenance } from "@/domain/schema";

export interface FieldStats {
  field: string;
  High: number;
  Medium: number;
  Low: number;
  known: number;
  estimated: number;
}

/** Calls `add` once for every labelled value in the dataset, with the field it belongs to. */
function eachProvenance(properties: readonly Property[], add: (field: string, prov: Provenance) => void): void {
  for (const p of properties) {
    add("India relevance", p.relevance.prov);
    add("Owner", p.owner.prov);
    for (const s of p.surfaces) {
      add("Environment", s.environment.prov);
      add("Platforms", s.platforms.prov);
      add("Media types", s.mediaTypes.prov);
      add("CPM", s.cpm.prov);
      add("Floor CPM", s.floor.prov);
      add("MAU", s.mau.prov);
      add("Metro skew", s.metroSkew.prov);
    }
    for (const l of p.languages) add("Languages", l.prov);
    for (const c of p.categories) add("Categories", c.prov);
    for (const a of p.affinities) add("Affinities", a.prov);
    add("Footprint", p.footprint.prov);
    add("Language mix", p.audience.languageMix.prov);
    add("Place split", p.audience.geo.prov);
    add("Gender split", p.audience.gender.prov);
    add("Age split", p.audience.age.prov);
    if (p.audience.under18) add("Under-18 share", p.audience.under18.prov);
    add("Income split", p.audience.income.prov);
  }
}

export function provenanceByField(properties: readonly Property[]): FieldStats[] {
  const rows = new Map<string, FieldStats>();
  eachProvenance(properties, (field, prov) => {
    const r = rows.get(field) ?? { field, High: 0, Medium: 0, Low: 0, known: 0, estimated: 0 };
    r[prov.confidence as Confidence] += 1;
    r[prov.status as Status] += 1;
    rows.set(field, r);
  });
  return [...rows.values()];
}

/** How many labelled values each rule produced, for the rule cards on the methodology page. */
export function ruleUsage(properties: readonly Property[]): ReadonlyMap<string, number> {
  const out = new Map<string, number>();
  eachProvenance(properties, (_field, prov) => out.set(prov.ruleId, (out.get(prov.ruleId) ?? 0) + 1));
  return out;
}
