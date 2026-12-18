// The blind factual audit. An independent auditor re-codes a seeded random sample of properties
// from primary sources without seeing the pipeline's answers. Agreement is measured against the
// pipeline's coding frozen at audit time (data/audit/pipeline-snapshot.v1.json), so fixes made
// afterwards cannot raise the score. Every disagreement needs a written resolution.
import { createHash } from "node:crypto";
import {
  CATEGORIES,
  ENVIRONMENTS,
  INDIA_RELEVANCE,
  LANGUAGES,
  MEDIA_TYPES,
  PLATFORMS,
  STATES,
} from "../src/domain/enums";
import type { Property } from "../src/domain/schema";
import { z } from "../src/domain/zod";

const RowSchema = z.object({
  csvRow: z.number().int().min(1),
  environment: z.enum(ENVIRONMENTS),
  platforms: z.array(z.enum(PLATFORMS)),
  mediaTypes: z.array(z.enum(MEDIA_TYPES)),
  sources: z.array(z.string()).default([]),
  note: z.string().optional(),
});

const CodedPropertySchema = z.object({
  key: z.string(),
  rows: z.array(RowSchema).min(1),
  languages: z.array(z.enum(LANGUAGES)),
  primaryCategory: z.enum(CATEGORIES),
  secondaryCategories: z.array(z.enum(CATEGORIES)).default([]),
  footprint: z.object({ national: z.boolean(), states: z.array(z.enum(STATES)), unclear: z.boolean().optional() }),
  relevance: z.enum(INDIA_RELEVANCE),
  unverified: z.array(z.string()).default([]),
  sources: z.array(z.string()).default([]),
  notes: z.string().optional(),
});

export const CodingSchema = z.object({
  auditor: z.string(),
  date: z.string(),
  properties: z.array(CodedPropertySchema).min(1),
});
export type Coding = z.infer<typeof CodingSchema>;
type CodedProperty = Coding["properties"][number];

export const ResolutionsSchema = z.record(z.string(), z.string().min(1));

/** The audited sample: a fixed seed, not a choice. Properties ranked by SHA-256 of "<id>|<seed>". */
export const AUDIT_SEED = "audit-20261218";
export const AUDIT_SAMPLE_SIZE = 12;
export function sampleIds(ids: readonly string[], seed = AUDIT_SEED, n = AUDIT_SAMPLE_SIZE): string[] {
  const hash = (id: string) => createHash("sha256").update(`${id}|${seed}`, "utf8").digest("hex");
  return [...ids].sort((a, b) => (hash(a) < hash(b) ? -1 : hash(a) > hash(b) ? 1 : 0)).slice(0, n);
}

export const AUDIT_FIELDS = [
  { id: "environment", label: "Environment (per CSV row)", perRow: true },
  { id: "platforms", label: "Platforms (per CSV row)", perRow: true },
  { id: "mediaTypes", label: "Media types (per CSV row)", perRow: true },
  { id: "languages", label: "Languages" },
  { id: "primaryCategory", label: "Primary category" },
  { id: "footprint", label: "Footprint" },
  { id: "relevance", label: "India relevance" },
] as const;

/** The pipeline's answers in the auditor's shape, for the properties the auditor coded. */
export function pipelineCoding(properties: readonly Property[], keys: readonly string[], date: string): Coding {
  return {
    auditor: "pipeline (frozen at audit time)",
    date,
    properties: keys.map((key) => {
      const p = properties.find((x) => x.id === key);
      if (!p) throw new Error(`audit: unknown property ${key}`);
      const primary = p.categories.find((c) => c.role === "primary");
      if (!primary) throw new Error(`audit: ${key} has no primary category`);
      return {
        key,
        rows: p.surfaces.map((s) => ({
          csvRow: s.csvRow,
          environment: s.environment.value,
          platforms: [...s.platforms.value],
          mediaTypes: [...s.mediaTypes.value],
          sources: [],
        })),
        languages: p.languages.map((l) => l.language),
        primaryCategory: primary.category,
        secondaryCategories: p.categories.filter((c) => c.role === "secondary").map((c) => c.category),
        footprint: { national: p.footprint.value.national, states: [...p.footprint.value.states], unclear: p.footprint.value.unknown },
        relevance: p.relevance.value,
        unverified: [],
        sources: [],
      };
    }),
  };
}

const ORDER: Record<string, readonly string[]> = { platforms: PLATFORMS, mediaTypes: MEDIA_TYPES, languages: LANGUAGES, states: STATES };
const list = (values: readonly string[], order: readonly string[]) =>
  values.length === 0 ? "none" : [...new Set(values)].sort((a, b) => order.indexOf(a) - order.indexOf(b)).join(", ");
const footprintText = (f: CodedProperty["footprint"]) =>
  f.national ? "National" : f.unclear || f.states.length === 0 ? "Unclear" : `States: ${list(f.states, STATES)}`;

export interface AuditResult {
  method: string;
  fields: { field: string; agree: number; n: number }[];
  disagreements: { propertyId: string; field: string; pipeline: string; auditor: string; resolution: string }[];
  skipped: number;
}

/** Exact-match agreement per field. A field the auditor marked unverified is left out of n. */
export function compareAudit(auditor: Coding, pipeline: Coding, resolutions: Record<string, string>, method: string): AuditResult {
  const tally = new Map<string, { agree: number; n: number }>(AUDIT_FIELDS.map((f) => [f.id, { agree: 0, n: 0 }]));
  const disagreements: AuditResult["disagreements"] = [];
  let skipped = 0;
  const record = (field: string, key: string, propertyId: string, label: string, mine: string, theirs: string) => {
    const t = tally.get(field)!;
    t.n += 1;
    if (mine === theirs) t.agree += 1;
    else disagreements.push({ propertyId, field: label, pipeline: mine, auditor: theirs, resolution: resolutions[key] ?? "" });
  };

  for (const a of auditor.properties) {
    const p = pipeline.properties.find((x) => x.key === a.key);
    if (!p) throw new Error(`audit: the auditor coded ${a.key}, which is not in the pipeline snapshot`);
    const unverified = new Set(a.unverified);
    for (const f of AUDIT_FIELDS) {
      if (unverified.has(f.id)) {
        skipped += "perRow" in f ? a.rows.length : 1;
        continue;
      }
      if ("perRow" in f) {
        for (const row of a.rows) {
          const mine = p.rows.find((r) => r.csvRow === row.csvRow);
          if (!mine) throw new Error(`audit: ${a.key} row ${row.csvRow} is not one of its CSV rows`);
          const label = `${f.label.replace(" (per CSV row)", "")}, row ${row.csvRow}`;
          const key = `${a.key}:${f.id}:r${row.csvRow}`;
          if (f.id === "environment") record(f.id, key, a.key, label, mine.environment, row.environment);
          else record(f.id, key, a.key, label, list(mine[f.id], ORDER[f.id]!), list(row[f.id], ORDER[f.id]!));
        }
        continue;
      }
      const key = `${a.key}:${f.id}`;
      if (f.id === "languages") record(f.id, key, a.key, f.label, list(p.languages, LANGUAGES), list(a.languages, LANGUAGES));
      else if (f.id === "primaryCategory") record(f.id, key, a.key, f.label, p.primaryCategory, a.primaryCategory);
      else if (f.id === "footprint") record(f.id, key, a.key, f.label, footprintText(p.footprint), footprintText(a.footprint));
      else record(f.id, key, a.key, f.label, p.relevance, a.relevance);
    }
  }
  return {
    method,
    fields: AUDIT_FIELDS.map((f) => ({ field: f.label, ...tally.get(f.id)! })),
    disagreements,
    skipped,
  };
}

/** Key used in data/audit/resolutions.v1.json for a disagreement. */
export function resolutionKey(propertyId: string, fieldLabel: string): string {
  const field = AUDIT_FIELDS.find((f) => fieldLabel === f.label || fieldLabel.startsWith(`${f.label.replace(" (per CSV row)", "")}, row `));
  if (!field) throw new Error(`audit: unknown field label ${fieldLabel}`);
  const row = /, row (\d+)$/.exec(fieldLabel);
  return row ? `${propertyId}:${field.id}:r${row[1]}` : `${propertyId}:${field.id}`;
}
