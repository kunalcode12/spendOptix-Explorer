// The dataset contract. scripts/build-data.ts produces JSON that must pass this schema, and the
// app parses the bundled JSON with it again at load, so a malformed value can never reach the UI.
import { z } from "./zod";
import {
  AFFINITIES,
  ATOMS,
  CATEGORIES,
  CONFIDENCE_LEVELS,
  CSV_TYPES,
  ENVIRONMENTS,
  INDIA_RELEVANCE,
  LANGUAGE_DEPTHS,
  LANGUAGE_KEYS,
  LANGUAGES,
  MAU_VERDICTS,
  MEDIA_TYPES,
  PLATFORMS,
  STATES,
  STATUSES,
} from "./enums";

export const ConfidenceSchema = z.enum(CONFIDENCE_LEVELS);
export const StatusSchema = z.enum(STATUSES);

/** Every derived value carries this: known or estimated, the rule and method, confidence, sources. */
export const ProvenanceSchema = z.object({
  status: StatusSchema,
  ruleId: z.string().min(1),
  method: z.string().min(1),
  confidence: ConfidenceSchema,
  sources: z.array(z.string().regex(/^E\d{3}$/)),
});
export type Provenance = z.infer<typeof ProvenanceSchema>;

const fact = <T extends z.ZodType>(value: T) => z.object({ value, prov: ProvenanceSchema });

export const EvidenceKindSchema = z.enum(["official", "secondary", "benchmark", "csv"]);
export const EvidenceSchema = z.object({
  id: z.string().regex(/^E\d{3}$/),
  /** The research note's own id (G5-F6, B1-50 …), so a row can be traced back to the research files. */
  ref: z.string().min(1),
  property: z.string().min(1),
  field: z.string().min(1),
  value: z.string().min(1),
  url: z.string().min(1),
  publisher: z.string().min(1),
  pageDate: z.string().min(1),
  retrieved: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: EvidenceKindSchema,
  note: z.string().min(1),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

const Int = z.number().int();
const Share = z.number().min(0).max(1);

export const OutlierSchema = z.object({
  csvType: z.enum(CSV_TYPES),
  median: z.number(),
  mad: z.number(),
  robustZ: z.number(),
  cap: z.number(),
});

export const MauCheckSchema = z.object({
  verdict: z.enum(MAU_VERDICTS),
  reference: z.number().nullable(),
  referenceLabel: z.string(),
  /** CSV MAU divided by the reference figure. */
  ratio: z.number().nullable(),
  note: z.string(),
});

export const SurfaceSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  csvRow: Int.min(1),
  csvName: z.string().min(1),
  csvType: z.enum(CSV_TYPES),
  environment: fact(z.enum(ENVIRONMENTS)),
  platforms: fact(z.array(z.enum(PLATFORMS)).min(1)),
  /** May be empty: a screen with no evidenced ad format matches no media-type filter. */
  mediaTypes: fact(z.array(z.enum(MEDIA_TYPES))),
  cpm: z.object({
    original: z.number().positive(),
    effective: z.number().positive(),
    outlier: OutlierSchema.nullable(),
    prov: ProvenanceSchema,
  }),
  floor: fact(z.number().positive()),
  mau: z.object({ csv: Int.positive(), value: Int.positive(), check: MauCheckSchema, prov: ProvenanceSchema }),
  /** How much more metro-heavy this screen's users are than the property's language base (odds multiplier, 1 = none). */
  metroSkew: fact(z.number().positive()),
});
export type Surface = z.infer<typeof SurfaceSchema>;

export const FLAG_KINDS = [
  "merged",
  "environment",
  "cpm-outlier",
  "cpm-templated",
  "mau",
  "foreign",
  "localised",
  "related",
  "minors",
  "language",
  "naming",
] as const;
export const FlagSchema = z.object({
  kind: z.enum(FLAG_KINDS),
  label: z.string().min(1),
  detail: z.string().min(1),
});
export type Flag = z.infer<typeof FlagSchema>;

/** A modelled percentage with one decimal (stored to tenths so small model differences are not rounded away). */
const Tenth = z
  .number()
  .min(0)
  .max(100)
  .refine((x) => Math.abs(x * 10 - Math.round(x * 10)) < 1e-9, "must have at most one decimal");
const Pct3 = z.tuple([Tenth, Tenth, Tenth]);
const Pct5 = z.tuple([Tenth, Tenth, Tenth, Tenth, Tenth]);
const Mix5 = z.tuple([Share, Share, Share, Share, Share]);

export const AudienceSchema = z.object({
  /** Share of users by main content language; sums to 1. "Other" = outside the canonical 11. */
  languageMix: z.object({ shares: z.partialRecord(z.enum(LANGUAGE_KEYS), Share), prov: ProvenanceSchema }),
  /** For each language present in the mix: share of those users in each geography atom (sums to 1). */
  geo: z.object({
    byLanguage: z.partialRecord(z.enum(LANGUAGE_KEYS), z.array(Share).length(ATOMS.length)),
    prov: ProvenanceSchema,
  }),
  gender: z.object({ pct: Pct3, prov: ProvenanceSchema }),
  age: z.object({ pct: Pct5, prov: ProvenanceSchema }),
  /** Share of all users under 18 (outside the 18+ age bands); null when not modelled. */
  under18: z.object({ share: Share, prov: ProvenanceSchema }).nullable(),
  income: z.object({
    pct: Pct5,
    /** Income mix of the property's metro users and of everyone else; their MAU-weighted blend is pct. */
    metro: Mix5,
    nonMetro: Mix5,
    prov: ProvenanceSchema,
  }),
});
export type Audience = z.infer<typeof AudienceSchema>;

export const PropertySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string().min(1),
  aliases: z.array(z.string()),
  about: z.string().min(1),
  owner: fact(z.string().min(1)),
  relevance: z.object({ value: z.enum(INDIA_RELEVANCE), reason: z.string().min(1), prov: ProvenanceSchema }),
  surfaces: z.array(SurfaceSchema).min(1),
  languages: z.array(z.object({ language: z.enum(LANGUAGES), depth: z.enum(LANGUAGE_DEPTHS), prov: ProvenanceSchema })),
  /** Indian languages outside the canonical 11 (Bhojpuri, Urdu …). */
  otherLanguages: z.array(z.string()),
  /** Non-Indian catalogue languages (Spanish, Korean …); never counted in reach. */
  foreignLanguages: z.array(z.string()),
  /** Languages seen in the research but not confirmed; not used for matching. */
  unclearLanguages: z.array(z.object({ language: z.string(), note: z.string() })),
  categories: z
    .array(z.object({ category: z.enum(CATEGORIES), role: z.enum(["primary", "secondary"]), prov: ProvenanceSchema }))
    .min(1),
  /** Where the property is aimed: national, a list of home states, or unknown (no India evidence). */
  footprint: fact(z.object({ national: z.boolean(), states: z.array(z.enum(STATES)), unknown: z.boolean() })),
  affinities: z.array(z.object({ affinity: z.enum(AFFINITIES), prov: ProvenanceSchema })),
  audience: AudienceSchema,
  flags: z.array(FlagSchema),
  related: z.array(z.object({ id: z.string(), note: z.string() })),
});
export type Property = z.infer<typeof PropertySchema>;

export const RuleSchema = z.object({
  id: z.string().min(1),
  field: z.string().min(1),
  name: z.string().min(1),
  text: z.string().min(1),
});
export type Rule = z.infer<typeof RuleSchema>;

export const QualityIssueSchema = z.object({
  id: z.string(),
  kind: z.enum(["duplicate", "environment", "outlier", "templated", "foreign", "mau", "language", "minors", "naming", "media"]),
  severity: z.enum(["fixed", "flagged", "note"]),
  title: z.string(),
  detail: z.string(),
  handling: z.string(),
  propertyIds: z.array(z.string()),
  csvRows: z.array(Int),
});
export type QualityIssue = z.infer<typeof QualityIssueSchema>;

export const OutlierStatSchema = z.object({
  csvType: z.enum(CSV_TYPES),
  n: Int,
  median: z.number(),
  mad: z.number(),
  q1: z.number(),
  q3: z.number(),
  robustFlags: z.array(Int),
  tukeyFlags: z.array(Int),
  templated: z.boolean(),
  modeShare: z.number(),
});

export const BenchmarkCheckSchema = z.object({
  id: z.string(),
  name: z.string(),
  model: z.string(),
  benchmark: z.string(),
  verdict: z.enum(["consistent", "close", "diverges"]),
  note: z.string(),
  sources: z.array(z.string()),
});

export const SensitivitySchema = z.object({
  scenario: z.string(),
  baselineTop5: z.array(z.string()),
  runs: z.array(z.object({ name: z.string(), top5: z.array(z.string()), kept: Int })),
});

export const AuditSchema = z.object({
  method: z.string(),
  fields: z.array(z.object({ field: z.string(), agree: Int, n: Int })),
  disagreements: z.array(z.object({ propertyId: z.string(), field: z.string(), pipeline: z.string(), auditor: z.string(), resolution: z.string() })),
});

/** Model-wide figures shown on the methodology page. */
export const ModelSummarySchema = z.object({
  languageBases: z.record(z.string(), z.partialRecord(z.enum(LANGUAGE_KEYS), Share)),
  nationalIncome: Mix5,
  cpiFactor: z.number().positive(),
  incomeThresholdsLakh: z.array(z.number().positive()),
  ctvMetroSkew: z.number().positive(),
  metroShareOfInternetUsers: Share,
});
export type ModelSummary = z.infer<typeof ModelSummarySchema>;

export const DatasetSchema = z.object({
  version: z.string(),
  csvSha256: z.string().regex(/^[0-9a-f]{64}$/),
  retrieved: z.string(),
  rows: Int,
  model: ModelSummarySchema,
  rules: z.array(RuleSchema),
  evidence: z.array(EvidenceSchema),
  properties: z.array(PropertySchema),
  quality: z.object({ issues: z.array(QualityIssueSchema), outlierStats: z.array(OutlierStatSchema) }),
  benchmarks: z.array(BenchmarkCheckSchema),
  sensitivity: SensitivitySchema.nullable(),
  audit: AuditSchema.nullable(),
});
export type Dataset = z.infer<typeof DatasetSchema>;
