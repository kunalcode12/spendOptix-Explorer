// Builds src/data/inventory.v1.json from the CSV, the curated research files, the evidence ledger
// and the versioned rules. `--check` rebuilds in memory and fails if the committed file differs,
// so the dataset can always be reproduced from its inputs. Any broken invariant fails the build.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { AGE_BANDS, ATOMS, INCOME_BANDS, LANGUAGE_KEYS, METROS } from "../src/domain/enums";
import type { State } from "../src/domain/enums";
import { runFilters, TEST_BRIEF_FILTERS } from "../src/domain/filters";
import { round } from "../src/domain/math";
import { DatasetSchema } from "../src/domain/schema";
import type { Dataset, Property, QualityIssue, Rule } from "../src/domain/schema";
import { sortMatches } from "../src/domain/sort";
import {
  buildProperties,
  convertAgeBands,
  CuratedSchema,
  GeoSchema,
  languageBases,
  parseInventoryCsv,
  parseLedger,
  RefIndex,
  RulesSchema,
  type Curated,
  type ModelInputs,
  type Rules,
} from "./model";
import { AUDIT_SEED, CodingSchema, compareAudit, ResolutionsSchema, sampleIds } from "./audit-lib";

const ROOT = resolve(__dirname, "..");
const OUT = join(ROOT, "src", "data", "inventory.v1.json");
const RETRIEVED = "2026-12-17";
const check = process.argv.includes("--check");
const quiet = process.argv.includes("--quiet");

const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const fail = (msg: string): never => {
  throw new Error(`build-data: ${msg}`);
};

// ----- Inputs -----------------------------------------------------------------------------------
const csvText = read("data/raw/inventory.csv");
const csv = parseInventoryCsv(csvText);
const evidence = parseLedger(read("data/evidence/ledger.csv"));
const idx = new RefIndex(evidence);
const rules = RulesSchema.parse(JSON.parse(read("data/rules/rules.v1.json")));
const geo = GeoSchema.parse(JSON.parse(read("data/rules/geo.v1.json")));
const curatedDir = join(ROOT, "data", "curated", "properties");
const curated: Curated[] = readdirSync(curatedDir)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => {
    const parsed = CuratedSchema.safeParse(JSON.parse(readFileSync(join(curatedDir, f), "utf8")));
    if (!parsed.success) fail(`${f}: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
    const c = parsed.data!;
    if (`${c.id}.json` !== f) fail(`${f}: id "${c.id}" does not match the file name`);
    return c;
  });

// Every CSV row belongs to exactly one property; ids and related links resolve.
const rowOwner = new Map<number, string>();
for (const c of curated) {
  for (const s of c.surfaces) {
    if (rowOwner.has(s.row)) fail(`CSV row ${s.row} claimed by ${rowOwner.get(s.row)} and ${c.id}`);
    rowOwner.set(s.row, c.id);
  }
  if (c.categories.filter((x) => x.role === "primary").length !== 1) fail(`${c.id}: needs exactly one primary category`);
}
for (const r of csv) if (!rowOwner.has(r.row)) fail(`CSV row ${r.row} (${r.name}) is not assigned to a property`);
const ids = new Set(curated.map((c) => c.id));
for (const c of curated) for (const r of c.related) if (!ids.has(r.id)) fail(`${c.id}: related id ${r.id} unknown`);

const inputs: ModelInputs = { csv, curated, idx, rules, geo };
const { properties, stats, diag } = buildProperties(inputs);

// ----- Rules shown on the methodology page ------------------------------------------------------
const ruleList: Rule[] = [
  { id: "R-CONF", field: "Confidence", name: "Confidence levels", text: Object.entries(rules.confidence).map(([k, v]) => `${k}: ${v}`).join(" ") },
  { id: "R-REL", field: "India relevance", name: "India relevance verdicts", text: Object.entries(rules.relevance.verdicts).map(([k, v]) => `${k}: ${v}`).join(" ") },
  { id: "R-MERGE", field: "Property", name: "Duplicates and variants", text: "CSV rows that are the same product (different names, screens or listings) are merged into one property. Each row stays as a screen with its own environment, CPM, floor and MAU; reach never adds screens." },
  { id: "R-OWNER", field: "Owner", name: "Owner", text: "Owner or operator as named by the cited sources (app store seller, company filings, the site itself)." },
  { id: "R-ENV", field: "Environment", name: "Environment", text: "OTT = a streaming service on phones and the web; CTV = an app or channel service on TV screens; App = a non-streaming mobile app; Web/mWeb = a website. Corrected from the evidence where the CSV type is wrong." },
  { id: "R-PLATFORM", field: "Platform", name: "Platform", text: "Where the product is published: Android and iOS stores, the web, TV app stores." },
  { id: "R-MEDIA", field: "Media type", name: "Media type", text: rules.mediaPolicy },
  { id: "R-CPM", field: "CPM", name: "CPM", text: "As given in the CSV rate card." },
  { id: "R-CPM-OUT", field: "CPM", name: "CPM outliers", text: `Within each CSV type, a CPM is an outlier when its robust z-score (0.6745 × distance from the median ÷ MAD) is above ${rules.cpm.outlier.zThreshold} and it is at least ${rules.cpm.outlier.minRelativeGap * 100}% from the median. It is capped at the robust limit, rounded to ₹${rules.cpm.outlier.roundDownTo}; the original stays visible.` },
  { id: "R-CPM-TPL", field: "CPM", name: "Templated rates", text: `When at least ${rules.cpm.templated.minModeShare * 100}% of a type's rows share one exact rate, rows at that rate are flagged as a likely placeholder and get confidence Low.` },
  { id: "R-FLOOR", field: "Floor CPM", name: "Floor CPM", text: `${rules.floor.note} Ratios: ${Object.entries(rules.floor.ratios).map(([k, v]) => `${k} ${Math.round(v * 100)}%`).join(", ")}.` },
  { id: "R-MAU", field: "Reach (MAU)", name: "MAU checks", text: `${rules.mau.policy} ${Object.entries(rules.mau.text).map(([k, v]) => `${k} (${rules.mau.confidence[k as keyof typeof rules.mau.confidence]}): ${v}`).join(" ")}` },
  { id: "R-LANG-DEPTH", field: "Language", name: "Language depth", text: "core = a main language; full = a full catalogue, section or channel set; partial = a thin slice. Only verified languages are listed; unconfirmed ones are shown as not verified and never match a filter." },
  { id: "R-LANG", field: "Language mix", name: "Language mix", text: `Each property's users are split by main content language: the benchmark mix for its lead screen (video: ${rules.language.bases.video.label}; TV: ${rules.language.bases.ctv.label}; web: ${rules.language.bases.text.label}), kept for the languages it carries and weighted by depth (core ${rules.language.depthWeights.core}, full ${rules.language.depthWeights.full}, partial ${rules.language.depthWeights.partial}). Company-reported shares override the model where they exist.` },
  { id: "R-GEO", field: "Geography", name: "Where users live", text: `For each language: Census 2011 speakers by state (Hindi and English as first, second or third language; others by mother tongue) and by metro (city language mix), scaled to 2026 by state population growth, times TRAI internet subscriptions per person (capped at ${rules.geo.internetCapPer100} per 100). ${rules.geo.notes.join(" ")}` },
  { id: "R-SKEW", field: "Geography", name: "Metro skew of TV screens", text: "A TV screen's users are more metro-heavy than the language base: the odds of being in a metro are multiplied by a factor from two benchmarks (or from the property's own published metro share)." },
  { id: "R-FOOT", field: "Geography", name: "Footprint", text: "National unless the property is built for specific states (regional editions or languages). Geography is targeting: a regional property matches its home states, or any place holding at least 1% of its users." },
  { id: "R-GENDER", field: "Gender", name: "Gender split", text: rules.gender.method },
  { id: "R-AGE", field: "Age", name: "Age split", text: rules.age.method },
  { id: "R-U18", field: "Age", name: "Under-18 users", text: rules.under18.method },
  { id: "R-INCOME", field: "Household income", name: "Household income", text: rules.income.method },
  { id: "R-CAT", field: "Content category", name: "Category policy", text: rules.categoryPolicy },
  ...rules.affinityRules.map((r) => ({ id: r.id, field: "Affinity", name: r.affinity, text: r.text })),
  { id: "R-REACH", field: "Reach in filters", name: "Reach in filters", text: `${rules.reach.formula}. ${rules.reach.method}` },
];

// ----- Data-quality issues -----------------------------------------------------------------------
const ISSUE: Record<string, { kind: QualityIssue["kind"]; severity: QualityIssue["severity"]; handling: string }> = {
  merged: { kind: "duplicate", severity: "fixed", handling: "Merged into one property; each CSV row is kept as a screen with its own CPM, floor and MAU, and reach never adds screens." },
  environment: { kind: "environment", severity: "fixed", handling: "Environment corrected from the evidence; the CSV type is still shown in the detail view." },
  "cpm-outlier": { kind: "outlier", severity: "fixed", handling: "Capped for filters, sorting, averages and budgets; the original CPM is shown beside it." },
  "cpm-templated": { kind: "templated", severity: "flagged", handling: "Kept as given with CPM confidence Low." },
  foreign: { kind: "foreign", severity: "flagged", handling: "Hidden by default and flagged; one click shows them." },
  mau: { kind: "mau", severity: "flagged", handling: "Kept as given (never replaced); confidence lowered and the check shown beside the figure." },
  language: { kind: "language", severity: "flagged", handling: "Matches no language filter; its users are spread like all internet users." },
  minors: { kind: "minors", severity: "flagged", handling: "Under-18 share estimated and removed from reach whenever an age filter is on." },
  naming: { kind: "naming", severity: "note", handling: "Display name normalised; the CSV name is kept as an alias and is searchable." },
  related: { kind: "duplicate", severity: "note", handling: "Kept separate (different product), with a note linking the two." },
  localised: { kind: "foreign", severity: "note", handling: "Kept visible: it sells Indian channels and languages." },
};
const issues: QualityIssue[] = [];
const issueId = (k: string) => `Q${String(issues.length + 1).padStart(2, "0")}-${k}`;
for (const p of properties) {
  for (const f of p.flags) {
    const meta = ISSUE[f.kind];
    if (!meta) continue;
    if (f.kind === "cpm-templated") continue; // one dataset-level issue below
    issues.push({
      id: issueId(meta.kind),
      kind: meta.kind,
      severity: meta.severity,
      title: `${p.name}: ${f.label}`,
      detail: f.detail,
      handling: meta.handling,
      propertyIds: [p.id],
      csvRows: p.surfaces.map((s) => s.csvRow),
    });
  }
  for (const s of p.surfaces) {
    if (s.mediaTypes.value.length === 0 || s.mediaTypes.prov.confidence === "Low") {
      issues.push({
        id: issueId("media"),
        kind: "media",
        severity: "flagged",
        title: `${p.name}: ${s.mediaTypes.value.length === 0 ? "no ad format evidenced" : "media type assumed"}`,
        detail: s.mediaTypes.prov.method,
        handling: s.mediaTypes.value.length === 0 ? "Listed with no media type, so it never matches a Display or Video filter." : "Listed as Display on the strength of the rate card alone, confidence Low.",
        propertyIds: [p.id],
        csvRows: [s.csvRow],
      });
    }
  }
}
for (const t of stats.filter((x) => x.templated)) {
  const rows = csv.filter((r) => r.type === t.csvType && r.cpm === t.modeValue).map((r) => r.row);
  issues.push({
    id: issueId("templated"),
    kind: "templated",
    severity: "flagged",
    title: `${t.csvType} rate card looks templated`,
    detail: `${rows.length} of ${t.n} ${t.csvType} rows are exactly ₹${t.modeValue}. Real publisher rate cards rarely coincide like this, so these may be placeholders.`,
    handling: ISSUE["cpm-templated"]!.handling,
    propertyIds: [...new Set(rows.map((r) => rowOwner.get(r)!))],
    csvRows: rows,
  });
}

// ----- Benchmark checks (the model against figures it was not fitted to) -------------------------
const verdictFor = (gapPts: number): "consistent" | "close" | "diverges" => (gapPts <= 5 ? "consistent" : gapPts <= 12 ? "close" : "diverges");
const pctTxt = (x: number) => `${Math.round(x * 1000) / 10}%`;
const benchmarks: Dataset["benchmarks"] = [];
{
  const all = diag.geoBase.allUsers;
  const total = all.reduce((a, b) => a + b, 0);
  const metro = all.slice(0, METROS.length).reduce((a, b) => a + b, 0) / total;
  benchmarks.push({
    id: "BM-GEO-METRO",
    name: "Share of internet users in the 8 metros",
    model: pctTxt(metro),
    benchmark: "14% in the top 9 metros (ICUBE 2024, includes Surat)",
    verdict: verdictFor(Math.abs(metro * 100 - 14) - 2),
    note: "The model's 8 metros exclude Surat (about 2% of internet users), so a gap of about 2 points is expected.",
    sources: idx.ids(["B1-33"]),
  });
}
const anchorChecks: [string, string[], string, string][] = [
  ["jiohotstar", ["Tamil", "Telugu", "Kannada", "Malayalam"], "B3-15", "South four languages, JioHotstar"],
  ["zee5", ["Hindi"], "B3-14", "Hindi, ZEE5"],
];
for (const [id, langs, ref, name] of anchorChecks) {
  const c = curated.find((x) => x.id === id)!;
  const un = diag.unanchored[id]!;
  const model = langs.reduce((a, l) => a + (un[l as keyof typeof un] ?? 0), 0);
  const target = c.evidence.languageAnchor!.share;
  benchmarks.push({
    id: `BM-LANG-${id}`,
    name: `Language share before anchoring: ${name}`,
    model: pctTxt(model),
    benchmark: `${pctTxt(target)} (${c.evidence.languageAnchor!.label})`,
    verdict: verdictFor(Math.abs(model - target) * 100),
    note: "The depth-weight model, before the company figure replaces it. The gap shows how far the generic model is from a real platform.",
    sources: idx.ids([ref]),
  });
}
for (const c of curated) {
  const ev = c.evidence.gender;
  if (!ev) continue;
  const model = diag.modelMale[c.id]!;
  benchmarks.push({
    id: `BM-GENDER-${c.id}`,
    name: `Male share without its own figure: ${c.name}`,
    model: pctTxt(model),
    benchmark: `${pctTxt(ev.male)} (${ev.label})`,
    verdict: verdictFor(Math.abs(model - ev.male) * 100),
    note: "Leave-one-out: the benchmark-and-tilt model is run without this property's published split, then compared with it.",
    sources: idx.ids(ev.refs),
  });
}
for (const c of curated) {
  const ev = c.evidence.age;
  if (!ev) continue;
  const model = diag.modelAge[c.id]!;
  const pub = convertAgeBands(ev.bands).adults;
  const m = model[0]! + model[1]!;
  const b = pub[0]! + pub[1]!;
  benchmarks.push({
    id: `BM-AGE-${c.id}`,
    name: `Adults aged 18–34 without its own figure: ${c.name}`,
    model: pctTxt(m),
    benchmark: `${pctTxt(b)} (${ev.label})`,
    verdict: verdictFor(Math.abs(m - b) * 100),
    note: "Leave-one-out on the age model, compared on the 18–34 share of adult users.",
    sources: idx.ids(ev.refs),
  });
}
{
  const stb = properties.find((p) => p.id === "jio-set-top-box");
  if (stb) {
    const top2 = (stb.audience.income.pct[0] + stb.audience.income.pct[1]) / 100;
    benchmarks.push({
      id: "BM-INCOME-CTV",
      name: "Premium + Upper-Middle income on a TV-only property (Jio Set-Top Box)",
      model: pctTxt(top2),
      benchmark: "44% of the CTV universe is NCCS A (WPP Media / The Trade Desk / Ormax, 2026)",
      verdict: verdictFor(Math.abs(top2 - 0.44) * 100),
      note: "NCCS is a class grade (education and durables), not income, so this is a loose check of the income model's level.",
      sources: idx.ids(["B1-29"]),
    });
  }
  // Reseller income splits (low / mid / high, band definitions not published): compared with our top band.
  const resellerIncome: [string, number, string, string][] = [
    ["moneycontrol", 0.16, "G6-F13", "Reseller (The Media Ant): income low 47 / mid 37 / high 16"],
    ["hindustan-times", 0.32, "G5-F40", "Reseller (The Media Ant): income low 52 / mid 16 / high 32"],
  ];
  for (const [id, high, ref, label] of resellerIncome) {
    const p = properties.find((x) => x.id === id);
    if (!p) continue;
    const top = p.audience.income.pct[0] / 100;
    benchmarks.push({
      id: `BM-INCOME-${id}`,
      name: `Premium income share: ${p.name}`,
      model: pctTxt(top),
      benchmark: `${pctTxt(high)} "high" (${label})`,
      verdict: verdictFor(Math.abs(top - high) * 100),
      note: "The reseller does not define its bands, and its two listings disagree with each other (the finance site poorer than the news site), so neither is used as input.",
      sources: idx.ids([ref]),
    });
  }
}

// ----- Sensitivity: does the test brief's top 5 survive changes to the assumptions? --------------
function top5(props: Property[]): string[] {
  return sortMatches(runFilters(props, TEST_BRIEF_FILTERS), { key: "reach", dir: "desc" })
    .slice(0, 5)
    .map((m) => m.property.id);
}
const baselineTop5 = top5(properties);
const variants: { name: string; edit: (r: Rules) => void; genderTilts?: boolean }[] = [
  { name: "Language depth weights doubled (full 0.5, partial 0.1)", edit: (r) => ((r.language.depthWeights.full = 0.5), (r.language.depthWeights.partial = 0.1)) },
  { name: "Language depth weights halved (full 0.125, partial 0.025)", edit: (r) => ((r.language.depthWeights.full = 0.125), (r.language.depthWeights.partial = 0.025)) },
  { name: "Metro English multiplier 1.5 instead of 2", edit: (r) => (r.geo.englishMetroMultiplier = 1.5) },
  { name: "Metro English multiplier 2.5 instead of 2", edit: (r) => (r.geo.englishMetroMultiplier = 2.5) },
  { name: "No TV metro skew", edit: (r) => ((r.geo.ctvMetroSkew.ctvShareInBigCities.value = 0.23), (r.geo.ctvMetroSkew.internetShareInBigCities.value = 0.23)) },
  { name: "No category or affinity gender tilts", edit: () => undefined, genderTilts: false },
  { name: "Unknown-gender shares doubled", edit: (r) => { for (const k of Object.keys(r.gender.unknownPct) as (keyof typeof r.gender.unknownPct)[]) r.gender.unknownPct[k] *= 2; } },
  { name: "Floors at 90% of CPM", edit: (r) => { for (const k of Object.keys(r.floor.ratios) as (keyof typeof r.floor.ratios)[]) r.floor.ratios[k] = 0.9; } },
];
const sensitivity: Dataset["sensitivity"] = {
  scenario: "The brief's test brief: women 25–34 in the 8 metros, Hindi or English, video on App/OTT/CTV, floor ≤ ₹250; top 5 by reach.",
  baselineTop5,
  runs: variants.map((v) => {
    const r = structuredClone(rules);
    v.edit(r);
    const out = buildProperties({ ...inputs, rules: r }, { genderTilts: v.genderTilts ?? true });
    const t5 = top5(out.properties);
    return { name: v.name, top5: t5, kept: t5.filter((x) => baselineTop5.includes(x)).length };
  }),
};

// ----- Assemble ----------------------------------------------------------------------------------
const bases = languageBases(rules, geo);
const r4 = (x: number) => round(x, 4);
const allUsers = diag.geoBase.allUsers;
// ----- Blind audit of factual fields (data/audit/; see scripts/audit-lib.ts) ---------------------
const audit = ((): Dataset["audit"] => {
  const files = ["blind-recode.v1.json", "pipeline-snapshot.v1.json", "resolutions.v1.json"].map((f) => join(ROOT, "data", "audit", f));
  if (!files.every((f) => existsSync(f))) return null;
  const [auditorFile, snapshotFile, resolutionsFile] = files as [string, string, string];
  const auditor = CodingSchema.parse(JSON.parse(readFileSync(auditorFile, "utf8")));
  const snapshot = CodingSchema.parse(JSON.parse(readFileSync(snapshotFile, "utf8")));
  const resolutions = ResolutionsSchema.parse(JSON.parse(readFileSync(resolutionsFile, "utf8")));
  // The sample must be exactly the seeded one, so no property can be swapped in or out after the fact.
  const expected = sampleIds(curated.map((c) => c.id)).sort().join(",");
  for (const [name, coding] of [["auditor", auditor], ["snapshot", snapshot]] as const) {
    const got = coding.properties.map((p) => p.key).sort().join(",");
    if (got !== expected) fail(`audit: the ${name} file covers ${got}, not the seeded sample ${expected}`);
  }
  const rows = auditor.properties.reduce((n, p) => n + p.rows.length, 0);
  const draft = compareAudit(auditor, snapshot, resolutions, "");
  const method =
    `An independent agent re-coded ${auditor.properties.length} of the ${curated.length} properties (${rows} CSV rows) on ${auditor.date}. ` +
    `The sample is the first ${auditor.properties.length} properties ranked by SHA-256 of "<id>|${AUDIT_SEED}", a fixed seed rather than a choice. ` +
    "The auditor saw only the CSV names and the field definitions, never this dataset, and worked from primary sources (store listings, official sites, company releases), " +
    "recording every page it opened. Agreement is an exact match against the pipeline's coding frozen at audit time, so later fixes cannot raise it" +
    (draft.skipped ? `; ${draft.skipped} judgments the auditor could not verify are left out of n.` : ".") +
    " Each disagreement was reviewed; the resolution says what changed and why.";
  const result = compareAudit(auditor, snapshot, resolutions, method);
  const unresolved = result.disagreements.filter((d) => !d.resolution);
  if (unresolved.length) fail(`audit: ${unresolved.length} disagreements have no resolution (run npx tsx scripts/audit-snapshot.ts)`);
  return { method: result.method, fields: result.fields, disagreements: result.disagreements };
})();

const dataset: Dataset = {
  version: `${rules.version}+${geo.version}`,
  csvSha256: createHash("sha256").update(readFileSync(join(ROOT, "data/raw/inventory.csv"))).digest("hex"),
  retrieved: RETRIEVED,
  rows: csv.length,
  model: {
    languageBases: Object.fromEntries(Object.entries(bases).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([l, s]) => [l, r4(s!)]))])),
    nationalIncome: diag.national.map(r4) as [number, number, number, number, number],
    cpiFactor: r4(diag.cpiFactor),
    incomeThresholdsLakh: diag.thresholds.map((x) => round(x, 3)),
    ctvMetroSkew: r4(diag.defaultCtvSkew),
    metroShareOfInternetUsers: r4(allUsers.slice(0, METROS.length).reduce((a, b) => a + b, 0) / allUsers.reduce((a, b) => a + b, 0)),
  },
  rules: ruleList,
  evidence,
  properties,
  quality: {
    issues,
    // modeValue is a build-time helper, not part of the published stats.
    outlierStats: stats.map((s) => {
      const out: Partial<typeof s> = { ...s };
      delete out.modeValue;
      return out as Omit<typeof s, "modeValue">;
    }),
  },
  benchmarks,
  sensitivity,
  audit,
};

// ----- Invariants (any failure stops the build) --------------------------------------------------
const parsed = DatasetSchema.safeParse(dataset);
if (!parsed.success) fail(`schema: ${parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
const problems: string[] = [];
const warnings: string[] = [];
const evidenceIds = new Set(evidence.map((e) => e.id));
const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const walkProv = (o: unknown, where: string) => {
  if (Array.isArray(o)) o.forEach((x, i) => walkProv(x, `${where}[${i}]`));
  else if (o && typeof o === "object") {
    for (const [k, v] of Object.entries(o)) {
      if (k === "prov") for (const s of (v as { sources: string[] }).sources) if (!evidenceIds.has(s)) problems.push(`${where}: unknown source ${s}`);
      walkProv(v, `${where}.${k}`);
    }
  }
};
const seenIds = new Set<string>();
for (const p of properties) {
  if (seenIds.has(p.id)) problems.push(`duplicate property id ${p.id}`);
  seenIds.add(p.id);
  const a = p.audience;
  if (Math.round(sum(a.gender.pct) * 10) !== 1000) problems.push(`${p.id}: gender does not add to 100`);
  if (Math.round(sum(a.age.pct) * 10) !== 1000) problems.push(`${p.id}: age does not add to 100`);
  if (Math.round(sum(a.income.pct) * 10) !== 1000) problems.push(`${p.id}: income does not add to 100`);
  if ([...a.gender.pct, ...a.age.pct, ...a.income.pct].some((x) => x < 0)) problems.push(`${p.id}: negative share`);
  const lm = sum(Object.values(a.languageMix.shares) as number[]);
  if (Math.abs(lm - 1) > 1e-4) problems.push(`${p.id}: language mix adds to ${lm}`);
  for (const [k, d] of Object.entries(a.geo.byLanguage)) {
    if (!(k in a.languageMix.shares)) problems.push(`${p.id}: geo for ${k} without a language share`);
    if (Math.abs(sum(d!) - 1) > 1e-4) problems.push(`${p.id}: geo ${k} adds to ${sum(d!)}`);
    if (d!.length !== ATOMS.length) problems.push(`${p.id}: geo ${k} has ${d!.length} atoms`);
  }
  for (const k of Object.keys(a.languageMix.shares)) if (!a.geo.byLanguage[k as keyof typeof a.geo.byLanguage]) problems.push(`${p.id}: no geography for ${k}`);
  if (Math.abs(sum(a.income.metro) - 1) > 1e-4 || Math.abs(sum(a.income.nonMetro) - 1) > 1e-4) problems.push(`${p.id}: income mixes do not add to 1`);
  for (const s of p.surfaces) {
    if (!(s.floor.value <= s.cpm.effective && s.floor.value <= s.cpm.original)) problems.push(`${s.id}: floor above CPM`);
    if (s.mau.value < 1) problems.push(`${s.id}: MAU below 1`);
  }
  if (p.languages.length === 0 && !a.languageMix.shares.Unknown) problems.push(`${p.id}: no languages but no Unknown mix`);
  walkProv(p, p.id);
}
// No two properties may share an audience: identical splits copied across properties count against the brief.
const vec = (p: Property) => [...p.audience.gender.pct, ...p.audience.age.pct, ...p.audience.income.pct].join(",");
const byVec = new Map<string, string[]>();
for (const p of properties) byVec.set(vec(p), [...(byVec.get(vec(p)) ?? []), p.id]);
for (const [, group] of byVec) if (group.length > 1) problems.push(`identical audience split: ${group.join(", ")}`);
for (const [name, get] of [
  ["gender", (p: Property) => p.audience.gender.pct.join(",")],
  ["age", (p: Property) => p.audience.age.pct.join(",")],
  ["income", (p: Property) => p.audience.income.pct.join(",")],
] as const) {
  const m = new Map<string, string[]>();
  for (const p of properties) m.set(get(p), [...(m.get(get(p)) ?? []), p.id]);
  for (const [v, group] of m) if (group.length > 2) warnings.push(`${name} split ${v} shared by ${group.join(", ")}`);
}
const brief = runFilters(properties, TEST_BRIEF_FILTERS);
if (brief.length === 0) problems.push("the test brief returns nothing");
for (const m of brief) if (m.reach.reach < 1) problems.push(`${m.property.id}: reach below 1`);
for (const p of properties) {
  const all = runFilters([p], { ...TEST_BRIEF_FILTERS, mediaTypes: [], environments: [], languages: [], metros: [], priceMax: null, genders: [], ages: [], showForeign: true });
  if (all.length !== 1 || all[0]!.reach.reach !== all[0]!.reach.mau) problems.push(`${p.id}: unfiltered reach should equal MAU`);
}
// JioHotstar must appear for Tamil or Telugu (the brief's own check).
if (!runFilters(properties, { ...TEST_BRIEF_FILTERS, mediaTypes: [], environments: [], metros: [], priceMax: null, genders: [], ages: [], languages: ["Tamil", "Telugu"] }).some((m) => m.property.id === "jiohotstar")) {
  problems.push("JioHotstar does not appear for Tamil or Telugu");
}
if (problems.length) fail(`invariants failed:\n  - ${problems.join("\n  - ")}`);

// ----- Write or check ----------------------------------------------------------------------------
const text = `${JSON.stringify(parsed.data)}\n`;
if (check) {
  let current = "";
  try {
    current = readFileSync(OUT, "utf8");
  } catch {
    fail(`${OUT} is missing; run npm run data`);
  }
  if (current !== text) fail("src/data/inventory.v1.json is out of date with its inputs; run npm run data");
  console.log(`data:check OK: ${properties.length} properties, ${csv.length} rows, ${evidence.length} evidence rows, ${issues.length} quality issues`);
} else {
  writeFileSync(OUT, text, "utf8");
  console.log(`wrote ${OUT} (${(text.length / 1024).toFixed(0)} KB): ${properties.length} properties, ${csv.length} rows, ${evidence.length} evidence rows`);
}
for (const w of warnings) console.warn(`warning: ${w}`);

if (!quiet && !check) {
  const lang = (p: Property) =>
    Object.entries(p.audience.languageMix.shares)
      .sort((a, b) => b[1]! - a[1]!)
      .slice(0, 3)
      .map(([k, v]) => `${k.slice(0, 3)} ${Math.round(v! * 100)}`)
      .join(" ");
  console.log("\nid                 rel  k     lang                  gender     age                income            ");
  for (const p of properties) {
    const ks = p.surfaces.map((s) => s.metroSkew.value).join("/");
    console.log(
      `${p.id.padEnd(18)} ${p.relevance.value.slice(0, 4)} ${ks.padEnd(5)} ${lang(p).padEnd(21)} ${p.audience.gender.pct.join("/").padEnd(10)} ${p.audience.age.pct.join("/").padEnd(18)} ${p.audience.income.pct.join("/")}`,
    );
  }
  console.log("\nTest brief:");
  for (const m of sortMatches(brief, { key: "reach", dir: "desc" })) {
    console.log(`  ${m.property.name.padEnd(20)} reach ${m.reach.reach.toLocaleString("en-IN").padStart(12)}  lead r${m.reach.lead.csvRow} floor ₹${m.reach.lead.floor.value}  lang ${(m.reach.langShare * 100).toFixed(1)}%  geo ${(m.reach.geoShare * 100).toFixed(1)}%  F ${(m.reach.genderShare * 100).toFixed(1)}%  25-34 ${(m.reach.ageShare * 100).toFixed(1)}%`);
  }
  console.log("\nBenchmarks:");
  for (const b of benchmarks) console.log(`  ${b.verdict.padEnd(10)} ${b.name}: model ${b.model} vs ${b.benchmark}`);
  console.log("\nSensitivity (baseline", baselineTop5.join(", "), ")");
  for (const r of sensitivity.runs) console.log(`  kept ${r.kept}/5  ${r.name}: ${r.top5.join(", ")}`);
  console.log(`\nnational income mix (Premium..Value): ${diag.national.map((x) => (x * 100).toFixed(1)).join(" / ")}; CPI factor ${diag.cpiFactor.toFixed(4)}; CTV k ${diag.defaultCtvSkew.toFixed(3)}`);
  void AGE_BANDS;
  void INCOME_BANDS;
  void LANGUAGE_KEYS;
  void (null as unknown as State);
}
