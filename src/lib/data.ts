// The bundled dataset, parsed with the same Zod schema the build used, so a malformed value can
// never reach the UI. Lookups for evidence rows, rules and properties live here too.
import raw from "@/data/inventory.v1.json";
import { DatasetSchema, type Evidence, type Property, type Rule } from "@/domain/schema";

export const dataset = DatasetSchema.parse(raw);
export const properties: readonly Property[] = dataset.properties;
export const propertyById: ReadonlyMap<string, Property> = new Map(properties.map((p) => [p.id, p]));

const evidenceById = new Map(dataset.evidence.map((e) => [e.id, e]));
export const getEvidence = (id: string): Evidence | undefined => evidenceById.get(id);

const ruleById = new Map(dataset.rules.map((r) => [r.id, r]));
export const getRule = (id: string): Rule | undefined => ruleById.get(id);

export const CSV_EVIDENCE_ID = "E001";

export type SplitKind = "gender" | "age" | "income";

/**
 * Properties whose modelled split is identical to another property's. The build allows this only
 * when the model inputs are identical and no property-level split was found; the UI says so.
 */
export const sharedSplits: ReadonlyMap<string, Partial<Record<SplitKind, string[]>>> = (() => {
  const out = new Map<string, Partial<Record<SplitKind, string[]>>>();
  for (const kind of ["gender", "age", "income"] as const) {
    const groups = new Map<string, Property[]>();
    for (const p of properties) {
      const key = p.audience[kind].pct.join(",");
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      for (const p of group) {
        const entry = out.get(p.id) ?? {};
        entry[kind] = group.filter((q) => q.id !== p.id).map((q) => q.name);
        out.set(p.id, entry);
      }
    }
  }
  return out;
})();

/** Counts shown in the header and on the quality page. */
export const datasetStats = {
  properties: properties.length,
  rows: dataset.rows,
  evidence: dataset.evidence.length,
  issues: dataset.quality.issues.length,
};
