// The data model behind the dataset: pure functions of (CSV, curated research, evidence ledger,
// rules, geography inputs). No I/O, no randomness, no clock, so the same inputs always give the
// same dataset, and the sensitivity runs can call it again with one rule changed.
import { z } from "zod";
import {
  AFFINITIES,
  AGE_BANDS,
  ATOMS,
  CATEGORIES,
  CSV_TYPES,
  ENVIRONMENTS,
  INCOME_BANDS,
  INDIA_RELEVANCE,
  LANGUAGE_DEPTHS,
  LANGUAGE_KEYS,
  LANGUAGES,
  MAU_VERDICTS,
  MEDIA_TYPES,
  METRO_STATE,
  METROS,
  PLATFORMS,
  STATES,
} from "../src/domain/enums";
import type { Confidence, CsvType, Environment, Language, LanguageKey, State, Status } from "../src/domain/enums";
import { floorTo, largestRemainder, median, quartiles, round } from "../src/domain/math";
import { FLAG_KINDS } from "../src/domain/schema";
import type { Evidence, Flag, Property, Provenance, Surface } from "../src/domain/schema";

// ---------------------------------------------------------------------------------------------
// Inputs
// ---------------------------------------------------------------------------------------------

const Refs = z.array(z.string().min(1));

/** One curated research file (data/curated/properties/*.json). Strict: a typo fails the build. */
export const CuratedSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: z.string().min(1),
    aliases: z.array(z.string()),
    about: z.string().min(1),
    owner: z.object({ value: z.string().min(1), refs: Refs }).strict(),
    relevance: z.object({ value: z.enum(INDIA_RELEVANCE), reason: z.string().min(1), refs: Refs }).strict(),
    surfaces: z
      .array(
        z
          .object({
            row: z.number().int().min(1),
            environment: z.enum(ENVIRONMENTS),
            environmentNote: z.string().min(1),
            environmentCorrected: z.boolean().optional(),
            environmentFromCsv: z.boolean().optional(),
            platforms: z.array(z.enum(PLATFORMS)).min(1),
            platformsFromCsv: z.boolean().optional(),
            media: z.array(z.enum(MEDIA_TYPES)),
            mediaNote: z.string().min(1),
            mediaInferred: z.boolean().optional(),
            mediaAssumed: z.boolean().optional(),
            refs: Refs,
            metroShare: z.object({ value: z.number().gt(0).lt(1), refs: Refs, label: z.string().min(1) }).strict().optional(),
            mau: z
              .object({
                verdict: z.enum(MAU_VERDICTS),
                reference: z.number().positive().nullable(),
                referenceLabel: z.string(),
                refs: Refs,
                note: z.string().min(1),
              })
              .strict(),
          })
          .strict(),
      )
      .min(1),
    languages: z.array(
      z.object({ language: z.enum(LANGUAGES), depth: z.enum(LANGUAGE_DEPTHS), refs: Refs, note: z.string().optional() }).strict(),
    ),
    unclearLanguages: z.array(z.object({ language: z.string().min(1), note: z.string().min(1) }).strict()),
    /** Set when the listed languages are verified but the rest of the line-up is not: says what could not be checked. */
    languagesIncomplete: z.string().min(1).optional(),
    otherLanguages: z.array(z.string().min(1)),
    otherLanguagesRefs: Refs.optional(),
    foreignLanguages: z.array(z.string().min(1)).optional(),
    categories: z
      .array(
        z
          .object({ category: z.enum(CATEGORIES), role: z.enum(["primary", "secondary"]), refs: Refs, note: z.string().optional() })
          .strict(),
      )
      .min(1),
    categoryNotes: z.string().optional(),
    footprint: z
      .object({
        national: z.boolean(),
        states: z.array(z.enum(STATES)),
        refs: Refs,
        inferred: z.boolean().optional(),
        unknown: z.boolean().optional(),
        note: z.string().optional(),
      })
      .strict(),
    affinities: z.array(z.object({ affinity: z.enum(AFFINITIES), refs: Refs, note: z.string().optional() }).strict()),
    evidence: z
      .object({
        languageAnchor: z
          .object({ languages: z.array(z.enum(LANGUAGES)).min(1), share: z.number().gt(0).lt(1), refs: Refs, label: z.string().min(1) })
          .strict()
          .optional(),
        gender: z
          .object({ male: z.number().gt(0).lt(1), refs: Refs, label: z.string().min(1), weak: z.boolean().optional() })
          .strict()
          .optional(),
        age: z
          .object({
            bands: z.array(z.object({ from: z.number().int(), to: z.number().int(), pct: z.number().min(0) }).strict()).min(1),
            refs: Refs,
            label: z.string().min(1),
          })
          .strict()
          .optional(),
        under18: z.object({ share: z.number().gt(0).lt(1), refs: Refs, label: z.string().min(1) }).strict().optional(),
      })
      .strict(),
    flags: z.array(z.object({ kind: z.enum(FLAG_KINDS), label: z.string().min(1), detail: z.string().min(1) }).strict()),
    related: z.array(z.object({ id: z.string().min(1), note: z.string().min(1) }).strict()),
  })
  .strict();
export type Curated = z.infer<typeof CuratedSchema>;

const Labelled = z.object({ value: z.number(), refs: Refs, label: z.string() });
const Vec5 = z.array(z.number()).length(5);

/** data/rules/rules.v1.json: every heuristic and parameter. */
export const RulesSchema = z.object({
  version: z.string(),
  confidence: z.record(z.string(), z.string()),
  relevance: z.object({ hiddenByDefault: z.array(z.enum(INDIA_RELEVANCE)), verdicts: z.record(z.string(), z.string()) }),
  cpm: z.object({
    outlier: z.object({ zThreshold: z.number(), minRelativeGap: z.number(), roundDownTo: z.number(), madScale: z.number() }),
    templated: z.object({ minModeShare: z.number() }),
  }),
  floor: z.object({ ratios: z.record(z.enum(ENVIRONMENTS), z.number().gt(0).lt(1)), roundDownTo: z.number(), note: z.string() }),
  mau: z.object({
    confidence: z.record(z.enum(MAU_VERDICTS), z.enum(["High", "Medium", "Low"])),
    text: z.record(z.enum(MAU_VERDICTS), z.string()),
    policy: z.string(),
  }),
  language: z.object({
    depthWeights: z.record(z.enum(LANGUAGE_DEPTHS), z.number().positive()),
    otherDepth: z.enum(LANGUAGE_DEPTHS),
    footprintNote: z.string(),
    baseByEnvironment: z.record(z.enum(ENVIRONMENTS), z.enum(["video", "ctv", "text"])),
    bases: z.object({
      video: z.object({
        label: z.string(),
        refs: Refs,
        shares: z.record(z.string(), z.number()),
        remainder: z.object({ pct: z.number(), splitByMotherTongue: z.array(z.string()) }),
      }),
      ctv: z.object({ label: z.string(), refs: Refs, shares: z.record(z.string(), z.number()), note: z.string() }),
      text: z.object({
        label: z.string(),
        refs: Refs,
        shares: z.record(z.string(), z.number()),
        remainder: z.object({
          indianNewsUsers: z.number(),
          otherInternetUsers: z.number(),
          eightLanguageInternetUsers: z.number(),
          splitByMotherTongue: z.array(z.string()),
        }),
        note: z.string(),
      }),
    }),
  }),
  geo: z.object({
    internetCapPer100: z.number(),
    metroInternetPer100: z.number(),
    hindiMetroRule: z.string(),
    englishMetroMultiplier: z.number().positive(),
    englishMetroMax: z.number().gt(0).max(1),
    footprintEpsilon: z.number().gt(0).max(1),
    ctvMetroSkew: z.object({ ctvShareInBigCities: Labelled, internetShareInBigCities: Labelled }),
    notes: z.array(z.string()),
  }),
  gender: z.object({
    baseMale: z.record(z.enum(ENVIRONMENTS), Labelled),
    unknownPct: z.record(z.enum(ENVIRONMENTS), z.number().min(0).max(50)),
    unknownNote: z.string(),
    categoryTilt: z.record(z.enum(CATEGORIES), z.number()),
    affinityTilt: z.record(z.enum(AFFINITIES), z.number()),
    secondaryWeight: z.number(),
    affinityWeight: z.number(),
    evidenceWeight: z.number().min(0).max(1),
    method: z.string(),
  }),
  age: z.object({
    mobileBase: z.object({ pct: Vec5, refs: Refs, label: z.string() }),
    populationAdults: z.object({ pct: Vec5, refs: Refs, label: z.string() }),
    ctvPopulationWeight: z.number().min(0).max(1),
    categoryMult: z.partialRecord(z.enum(CATEGORIES), Vec5),
    affinityMult: z.partialRecord(z.enum(AFFINITIES), Vec5),
    secondaryWeight: z.number(),
    affinityWeight: z.number(),
    evidenceWeight: z.number().min(0).max(1),
    method: z.string(),
  }),
  income: z.object({
    classes: z.object({
      refs: Refs,
      label: z.string(),
      thresholdsLakh: z.array(z.number().positive()).length(3),
      fy21: z.array(z.number()).length(4),
      fy31: z.array(z.number()).length(4),
      fy26Weight: z.number().min(0).max(1),
    }),
    cpi: z.object({ refs: Refs, label: z.string(), ratesPct: z.array(z.number()).min(1) }),
    paretoAlpha: z.number().positive(),
    bandEdgesLakh: z.array(z.number().positive()).length(4),
    tilt: z.object({
      metroGamma: z.number(),
      stateDensityDelta: z.number(),
      englishBeta: z.number(),
      ctvBeta: z.number(),
      financeBeta: z.number(),
    }),
    affinityTilt: z.partialRecord(z.enum(AFFINITIES), z.number()),
    affinityWeight: z.number(),
    method: z.string(),
  }),
  under18: z.object({ method: z.string() }),
  affinityRules: z.array(z.object({ id: z.string(), affinity: z.enum(AFFINITIES), text: z.string() })).length(AFFINITIES.length),
  categoryPolicy: z.string(),
  mediaPolicy: z.string(),
  reach: z.object({ formula: z.string(), method: z.string() }),
  about: z.string(),
});
export type Rules = z.infer<typeof RulesSchema>;

const StateGeo = z.object({
  pop2011: z.number().positive().optional(),
  pop2026: z.number().positive(),
  hindiPct: z.number().min(0).max(100).optional(),
  englishPct: z.number().min(0).max(100).optional(),
  internetPer100: z.number().positive(),
  splitOf: z.string().optional(),
  parts2011: z
    .array(z.object({ name: z.string(), pop2011: z.number().positive(), hindiPct: z.number(), englishPct: z.number() }))
    .optional(),
  note: z.string().optional(),
});
/** data/rules/geo.v1.json: Census, TRAI and population inputs, as published. */
export const GeoSchema = z.object({
  version: z.string(),
  about: z.string(),
  refs: z.record(z.string(), Refs),
  india: z.object({ pop2011: z.number(), internetUrbanPer100: z.number(), internetPer100: z.number() }),
  states: z.record(z.enum(STATES), StateGeo),
  splits: z.object({
    undividedJK: z.object({ pop2011: z.number(), by: z.literal("pop2026"), note: z.string() }),
    undividedAP: z.object({ states: z.tuple([z.literal("Andhra Pradesh"), z.literal("Telangana")]), by: z.literal("pop2011"), note: z.string() }),
  }),
  motherTongue: z
    .object({ about: z.string() })
    .catchall(z.object({ india: z.number().positive(), states: z.record(z.string(), z.number().positive()).optional() })),
  metros: z
    .object({ about: z.string() })
    .catchall(
      z.object({ state: z.enum(STATES), uaPop2011: z.number().positive(), pct: z.record(z.string(), z.number().min(0)), notes: z.string().optional() }),
    ),
});
export type Geo = z.infer<typeof GeoSchema>;

export interface CsvRow {
  row: number;
  name: string;
  type: CsvType;
  cpm: number;
  mau: number;
}

/** RFC 4180 field splitter for one line (the inputs have no embedded line breaks). */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

const csvLines = (text: string): string[] =>
  text
    .replace(/^﻿/, "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((l) => l.trim() !== "");

export function parseInventoryCsv(text: string): CsvRow[] {
  const [head, ...lines] = csvLines(text);
  if (splitCsvLine(head ?? "").join(",") !== "property_name,type,cpm_inr,monthly_users") {
    throw new Error("inventory.csv: unexpected header");
  }
  return lines.map((line, i) => {
    const [name, type, cpm, mau] = splitCsvLine(line);
    const t = CSV_TYPES.find((x) => x === type);
    const c = Number(cpm);
    const m = Number((mau ?? "").replace(/,/g, ""));
    if (!name || !t || !(c > 0) || !Number.isInteger(m) || m < 1) throw new Error(`inventory.csv row ${i + 1}: bad value`);
    return { row: i + 1, name, type: t, cpm: c, mau: m };
  });
}

export function parseLedger(text: string): Evidence[] {
  const [head, ...lines] = csvLines(text);
  const cols = splitCsvLine(head ?? "");
  const want = ["id", "ref", "property", "field", "value", "url", "publisher", "page_date", "retrieved", "kind", "note"];
  if (cols.join(",") !== want.join(",")) throw new Error("ledger.csv: unexpected header");
  return lines.map((line) => {
    const c = splitCsvLine(line);
    if (c.length !== want.length) throw new Error(`ledger.csv: bad row ${line.slice(0, 40)}`);
    return {
      id: c[0]!,
      ref: c[1]!,
      property: c[2]!,
      field: c[3]!,
      value: c[4]!,
      url: c[5]!,
      publisher: c[6]!,
      pageDate: c[7]!,
      retrieved: c[8]!,
      kind: c[9] as Evidence["kind"],
      note: c[10]!,
    };
  });
}

// ---------------------------------------------------------------------------------------------
// Evidence references and provenance
// ---------------------------------------------------------------------------------------------

export class RefIndex {
  private readonly byRef = new Map<string, Evidence>();
  private readonly byId = new Map<string, Evidence>();
  constructor(readonly evidence: readonly Evidence[]) {
    for (const e of evidence) {
      if (this.byRef.has(e.ref) || this.byId.has(e.id)) throw new Error(`ledger: duplicate ${e.ref}/${e.id}`);
      this.byRef.set(e.ref, e);
      this.byId.set(e.id, e);
    }
  }
  get(ref: string): Evidence {
    const e = this.byRef.get(ref) ?? this.byId.get(ref);
    if (!e) throw new Error(`unknown evidence ref "${ref}"`);
    return e;
  }
  /** Ledger ids (E###) for research refs, deduplicated and sorted. Throws on an unknown ref. */
  ids(refs: readonly string[]): string[] {
    return [...new Set(refs.map((r) => this.get(r).id))].sort();
  }
  /** High if any cited source is official (owner, regulator, app store), else Medium. */
  confidence(refs: readonly string[]): Confidence {
    if (refs.length === 0) return "Low";
    return refs.some((r) => this.get(r).kind === "official") ? "High" : "Medium";
  }
}

export const CSV_REF = "E001";

export function provenance(
  idx: RefIndex,
  status: Status,
  ruleId: string,
  method: string,
  confidence: Confidence,
  refs: readonly string[],
): Provenance {
  return { status, ruleId, method, confidence, sources: idx.ids(refs) };
}

const CONF_ORDER: Confidence[] = ["High", "Medium", "Low"];
export const minConfidence = (...levels: Confidence[]): Confidence =>
  CONF_ORDER[Math.max(...levels.map((l) => CONF_ORDER.indexOf(l)))]!;

// ---------------------------------------------------------------------------------------------
// Prices: outliers and floors
// ---------------------------------------------------------------------------------------------

export interface TypeStats {
  csvType: CsvType;
  n: number;
  median: number;
  mad: number;
  q1: number;
  q3: number;
  robustFlags: number[];
  tukeyFlags: number[];
  templated: boolean;
  modeShare: number;
  modeValue: number;
}

export interface OutlierInfo {
  csvType: CsvType;
  median: number;
  mad: number;
  robustZ: number;
  cap: number;
}

export function priceStats(rows: readonly CsvRow[], rules: Rules): { stats: TypeStats[]; outliers: Map<number, OutlierInfo> } {
  const { zThreshold, minRelativeGap, roundDownTo, madScale } = rules.cpm.outlier;
  const stats: TypeStats[] = [];
  const outliers = new Map<number, OutlierInfo>();
  for (const t of CSV_TYPES) {
    const group = rows.filter((r) => r.type === t);
    if (group.length === 0) continue;
    const values = group.map((r) => r.cpm);
    const med = median(values);
    const mad = median(values.map((x) => Math.abs(x - med)));
    const { q1, q3 } = quartiles(values);
    const iqr = q3 - q1;
    const counts = new Map<number, number>();
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
    let modeValue = values[0]!;
    for (const [v, c] of counts) if (c > (counts.get(modeValue) ?? 0) || (c === counts.get(modeValue) && v < modeValue)) modeValue = v;
    const modeShare = (counts.get(modeValue) ?? 0) / values.length;
    const robustFlags: number[] = [];
    const tukeyFlags: number[] = [];
    for (const r of group) {
      const dev = r.cpm - med;
      const z = mad > 0 ? (madScale * dev) / mad : dev === 0 ? 0 : Math.sign(dev) * Infinity;
      if (Math.abs(z) > zThreshold && Math.abs(dev) / med >= minRelativeGap) {
        robustFlags.push(r.row);
        const limit = (zThreshold * mad) / madScale;
        const cap = dev > 0 ? floorTo(med + limit, roundDownTo) : Math.ceil((med - limit) / roundDownTo) * roundDownTo;
        outliers.set(r.row, { csvType: t, median: med, mad, robustZ: round(z, 3), cap });
      }
      if (r.cpm < q1 - 1.5 * iqr || r.cpm > q3 + 1.5 * iqr) tukeyFlags.push(r.row);
    }
    stats.push({
      csvType: t,
      n: group.length,
      median: med,
      mad,
      q1,
      q3,
      robustFlags,
      tukeyFlags,
      templated: modeShare >= rules.cpm.templated.minModeShare,
      modeShare: round(modeShare, 4),
      modeValue,
    });
  }
  return { stats, outliers };
}

export function floorFor(effectiveCpm: number, originalCpm: number, env: Environment, rules: Rules): number {
  const f = floorTo(effectiveCpm * rules.floor.ratios[env], rules.floor.roundDownTo);
  return Math.max(rules.floor.roundDownTo, Math.min(f, originalCpm, effectiveCpm));
}

// ---------------------------------------------------------------------------------------------
// Language mix
// ---------------------------------------------------------------------------------------------

export type LanguageShares = Partial<Record<LanguageKey, number>>;
export type BaseName = "video" | "ctv" | "text";

/** Canonical mother-tongue speakers outside the 11 languages: India total minus the 11. */
export function otherMotherTongue(geo: Geo): number {
  let s = 0;
  for (const l of LANGUAGES) s += geo.motherTongue[l]?.india ?? 0;
  return geo.india.pop2011 - s;
}

const mtCount = (geo: Geo, key: string): number => {
  if (key === "Other") return otherMotherTongue(geo);
  const v = geo.motherTongue[key]?.india;
  if (!v) throw new Error(`motherTongue: no India count for ${key}`);
  return v;
};

function normaliseShares(s: LanguageShares): LanguageShares {
  const total = Object.values(s).reduce((a, b) => a + (b ?? 0), 0);
  if (!(total > 0)) throw new Error("language shares: empty");
  const out: LanguageShares = {};
  for (const k of LANGUAGE_KEYS) if ((s[k] ?? 0) > 0) out[k] = s[k]! / total;
  return out;
}

/** The three benchmark language mixes (shares adding to 1), with remainders split by mother tongue. */
export function languageBases(rules: Rules, geo: Geo): Record<BaseName, LanguageShares> {
  const b = rules.language.bases;
  const split = (total: number, keys: readonly string[], into: LanguageShares) => {
    const counts = keys.map((k) => mtCount(geo, k));
    const sum = counts.reduce((a, c) => a + c, 0);
    keys.forEach((k, i) => (into[k as LanguageKey] = (into[k as LanguageKey] ?? 0) + (total * counts[i]!) / sum));
  };
  const video: LanguageShares = { ...(b.video.shares as LanguageShares) };
  split(b.video.remainder.pct, b.video.remainder.splitByMotherTongue, video);
  const text: LanguageShares = { ...(b.text.shares as LanguageShares) };
  const r = b.text.remainder;
  split((r.indianNewsUsers * r.otherInternetUsers) / r.eightLanguageInternetUsers, r.splitByMotherTongue, text);
  const ctv: LanguageShares = { ...(b.ctv.shares as LanguageShares) };
  for (const s of [video, text, ctv]) for (const k of Object.keys(s)) if (!(LANGUAGE_KEYS as readonly string[]).includes(k)) throw new Error(`language base: unknown key ${k}`);
  return { video: normaliseShares(video), ctv: normaliseShares(ctv), text: normaliseShares(text) };
}

export interface LanguageMixResult {
  shares: LanguageShares;
  /** The mix before a property's own anchor was applied (for the benchmark check). */
  unanchored: LanguageShares;
  base: BaseName;
  confidence: Confidence;
  method: string;
  refs: string[];
}

export function languageMix(
  cur: Curated,
  leadEnv: Environment,
  rules: Rules,
  bases: Record<BaseName, LanguageShares>,
  /** Share of a language's internet users inside the property's footprint (1 for a national property). */
  coverage: (key: LanguageKey) => number = () => 1,
): LanguageMixResult {
  const baseName = rules.language.baseByEnvironment[leadEnv];
  const base = bases[baseName];
  const baseRefs = rules.language.bases[baseName].refs;
  const langRefs = cur.languages.flatMap((l) => l.refs);
  if (cur.languages.length === 0) {
    return {
      shares: { Unknown: 1 },
      unanchored: { Unknown: 1 },
      base: baseName,
      confidence: "Low",
      method: "No Indian content language could be verified, so no language filter matches it and its users are spread like all internet users in India.",
      refs: [],
    };
  }
  const w = rules.language.depthWeights;
  const raw: LanguageShares = {};
  for (const l of cur.languages) raw[l.language] = (base[l.language] ?? 0) * w[l.depth] * coverage(l.language);
  if (cur.otherLanguages.length > 0) raw.Other = (base.Other ?? 0) * w[rules.language.otherDepth] * coverage("Other");
  if (cur.languagesIncomplete) {
    // The rest of its line-up could not be verified: that part of the benchmark mix stays Unknown, which no language filter matches.
    if (cur.languages.some((l) => l.depth !== "core")) throw new Error(`${cur.id}: languagesIncomplete expects only main (core) languages`);
    const listed = new Set<string>([...cur.languages.map((l) => l.language), ...(cur.otherLanguages.length > 0 ? ["Other"] : [])]);
    raw.Unknown = Object.entries(base)
      .filter(([k]) => !listed.has(k) && k !== "Unknown")
      .reduce((a, [k, v]) => a + (v ?? 0) * coverage(k as LanguageKey), 0);
  }
  const unanchored = normaliseShares(raw);
  let shares = unanchored;
  const anchor = cur.evidence.languageAnchor;
  const regional = !cur.footprint.national && !cur.footprint.unknown && cur.footprint.states.length > 0;
  const onlyOne = cur.languages.length === 1 && cur.otherLanguages.length === 0 && !cur.languagesIncomplete;
  const named = cur.languages.map((l) => l.language).join(" and ");
  let method = onlyOne
    ? `${cur.languages[0]!.language} is its only content language, so every user is counted as a ${cur.languages[0]!.language}-language user.`
    : cur.languagesIncomplete
      ? `Benchmark mix for its lead screen (${rules.language.bases[baseName].label}) taken as it is: its ${named} users count as ${named}-language users, and the other ${Math.round((unanchored.Unknown ?? 0) * 100)}% stay "not verified", which no language filter matches. ${cur.languagesIncomplete}`
      : `Benchmark mix for its lead screen (${rules.language.bases[baseName].label}) kept only for the languages it carries, weighted by depth (main ${w.core}, full catalogue ${w.full}, thin slice ${w.partial})${regional ? " and by how many of each language's users live in its home states" : ""}, rescaled to 100%.`;
  let confidence: Confidence = onlyOne ? "Medium" : "Low";
  const refs = [...baseRefs, ...langRefs];
  if (anchor) {
    const group = anchor.languages.filter((l) => (unanchored[l] ?? 0) > 0);
    const g = group.reduce((a, l) => a + (unanchored[l] ?? 0), 0);
    if (g > 0 && g < 1) {
      const out: LanguageShares = {};
      for (const k of LANGUAGE_KEYS) {
        const v = unanchored[k];
        if (!v) continue;
        out[k] = (group as string[]).includes(k) ? (v * anchor.share) / g : (v * (1 - anchor.share)) / (1 - g);
      }
      shares = out;
      method += ` Then anchored so ${anchor.languages.join(" + ")} = ${Math.round(anchor.share * 100)}% (${anchor.label}).`;
      confidence = "Medium";
      refs.push(...anchor.refs);
    }
  }
  return { shares, unanchored, base: baseName, confidence, method, refs };
}

// ---------------------------------------------------------------------------------------------
// Geography: where each language's internet users live (44 atoms = 8 metros + 36 states/UTs)
// ---------------------------------------------------------------------------------------------

export interface StateRow {
  state: State;
  pop2011: number;
  pop2026: number;
  growth: number;
  hindiPct: number;
  englishPct: number;
  /** Internet subscriptions per person, capped. */
  density: number;
}

export function stateRows(geo: Geo, rules: Rules): Map<State, StateRow> {
  const out = new Map<State, StateRow>();
  const cap = rules.geo.internetCapPer100;
  for (const s of STATES) {
    const g = geo.states[s];
    if (!g) throw new Error(`geo: missing state ${s}`);
    let pop2011: number;
    let hindiPct = g.hindiPct ?? NaN;
    let englishPct = g.englishPct ?? NaN;
    if (g.parts2011) {
      pop2011 = g.parts2011.reduce((a, p) => a + p.pop2011, 0);
      hindiPct = g.parts2011.reduce((a, p) => a + p.pop2011 * p.hindiPct, 0) / pop2011;
      englishPct = g.parts2011.reduce((a, p) => a + p.pop2011 * p.englishPct, 0) / pop2011;
    } else if (g.splitOf) {
      if (g.splitOf !== "undividedJK") throw new Error(`geo: unknown split ${g.splitOf}`);
      const parts = STATES.filter((x) => geo.states[x]?.splitOf === g.splitOf);
      const total2026 = parts.reduce((a, x) => a + geo.states[x]!.pop2026, 0);
      pop2011 = (geo.splits.undividedJK.pop2011 * g.pop2026) / total2026;
    } else {
      if (!g.pop2011) throw new Error(`geo: ${s} has no 2011 population`);
      pop2011 = g.pop2011;
    }
    if (!Number.isFinite(hindiPct) || !Number.isFinite(englishPct)) throw new Error(`geo: ${s} lacks Hindi/English %`);
    out.set(s, {
      state: s,
      pop2011,
      pop2026: g.pop2026,
      growth: g.pop2026 / pop2011,
      hindiPct,
      englishPct,
      density: Math.min(g.internetPer100, cap) / 100,
    });
  }
  return out;
}

/** Speakers (2011) of a language key in every state, before metros are carved out. */
export function stateSpeakers2011(key: LanguageKey, rows: Map<State, StateRow>, geo: Geo): Map<State, number> {
  const out = new Map<State, number>();
  if (key === "Hindi" || key === "English" || key === "Other" || key === "Unknown") {
    for (const r of rows.values()) {
      const share = key === "Hindi" ? r.hindiPct / 100 : key === "English" ? r.englishPct / 100 : 1;
      out.set(r.state, share * r.pop2011);
    }
    return out;
  }
  const mt = geo.motherTongue[key];
  if (!mt?.states) throw new Error(`geo: no state counts for ${key}`);
  const ap = rows.get("Andhra Pradesh")!;
  const tg = rows.get("Telangana")!;
  let listed = 0;
  for (const [name, count] of Object.entries(mt.states)) {
    listed += count;
    if (name === "undividedAP") {
      const t = ap.pop2011 + tg.pop2011;
      out.set("Andhra Pradesh", (count * ap.pop2011) / t);
      out.set("Telangana", (count * tg.pop2011) / t);
    } else {
      const st = STATES.find((x) => x === name);
      if (!st) throw new Error(`geo: unknown state "${name}" for ${key}`);
      out.set(st, count);
    }
  }
  const residual = Math.max(0, mt.india - listed);
  const unlisted = STATES.filter((s) => !out.has(s));
  const pop = unlisted.reduce((a, s) => a + rows.get(s)!.pop2011, 0);
  for (const s of unlisted) out.set(s, (residual * rows.get(s)!.pop2011) / pop);
  return out;
}

export interface GeoBase {
  /** P(atom | language), each array adds to 1, in ATOMS order. */
  dist: Record<LanguageKey, number[]>;
  /** Internet users by atom (all people), for the benchmark check. */
  allUsers: number[];
  /** Internet subscriptions per person in each atom (capped), in ATOMS order. */
  density: number[];
  /** Metro-rest density by state, for the methodology table. */
  restDensity: Partial<Record<State, number>>;
}

export function geoBase(geo: Geo, rules: Rules): GeoBase {
  const rows = stateRows(geo, rules);
  const metroDensity = rules.geo.metroInternetPer100 / 100;
  const metroEntries = METROS.map((m) => {
    const g = geo.metros[m];
    if (!g || g.state !== METRO_STATE[m]) throw new Error(`geo: metro ${m} missing or in the wrong state`);
    return { metro: m, ...g };
  });

  // Density of the rest of each state that has metros: keeps the state's total subscriptions.
  const restDensity: Partial<Record<State, number>> = {};
  for (const r of rows.values()) {
    const ms = metroEntries.filter((m) => m.state === r.state);
    if (ms.length === 0) continue;
    const metroPop = ms.reduce((a, m) => a + m.uaPop2011 * r.growth, 0);
    const restPop = r.pop2026 - metroPop;
    restDensity[r.state] = restPop > 0 ? Math.max(0, (r.pop2026 * r.density - metroPop * metroDensity) / restPop) : 0;
  }

  const dist = {} as Record<LanguageKey, number[]>;
  let allUsers: number[] = [];
  for (const key of LANGUAGE_KEYS) {
    const state2011 = stateSpeakers2011(key, rows, geo);
    const users = new Array<number>(ATOMS.length).fill(0);
    // Metro speakers (2011), then the rest of the state.
    const metro2011 = new Map<string, number>();
    for (const m of metroEntries) {
      const r = rows.get(m.state)!;
      let share: number;
      if (key === "Hindi") share = Math.max(m.pct.Hindi ?? 0, r.hindiPct) / 100;
      else if (key === "English") share = Math.min((r.englishPct / 100) * rules.geo.englishMetroMultiplier, rules.geo.englishMetroMax);
      else if (key === "Other" || key === "Unknown") share = 1;
      else share = (m.pct[key] ?? 0) / 100;
      metro2011.set(m.metro, share * m.uaPop2011);
    }
    if (key === "English") {
      // The metros of a state never hold more English speakers than the state's Census total.
      for (const s of STATES) {
        const ms = metroEntries.filter((m) => m.state === s);
        const inMetros = ms.reduce((a, m) => a + metro2011.get(m.metro)!, 0);
        const total = state2011.get(s)!;
        if (inMetros > total && inMetros > 0) for (const m of ms) metro2011.set(m.metro, (metro2011.get(m.metro)! * total) / inMetros);
      }
    }
    METROS.forEach((m, i) => {
      const r = rows.get(METRO_STATE[m])!;
      users[i] = metro2011.get(m)! * r.growth * metroDensity;
    });
    STATES.forEach((s, j) => {
      const r = rows.get(s)!;
      const inMetros = metroEntries.filter((m) => m.state === s).reduce((a, m) => a + metro2011.get(m.metro)!, 0);
      const rest2011 = Math.max(0, state2011.get(s)! - inMetros);
      const density = restDensity[s] ?? r.density;
      users[METROS.length + j] = rest2011 * r.growth * density;
    });
    const total = users.reduce((a, b) => a + b, 0);
    dist[key] = users.map((u) => u / total);
    if (key === "Unknown") allUsers = users;
  }
  const density = [
    ...METROS.map(() => metroDensity),
    ...STATES.map((s) => restDensity[s] ?? rows.get(s)!.density),
  ];
  return { dist, allUsers, density, restDensity };
}

/** Weight of each atom for a property: 1 at home, epsilon elsewhere; all 1 for a national property. */
export function footprintWeights(cur: Curated, epsilon: number): number[] {
  const fp = cur.footprint;
  if (fp.national || fp.unknown || fp.states.length === 0) return ATOMS.map(() => 1);
  const home = homeAtoms(fp.states);
  return ATOMS.map((_, a) => (home.has(a) ? 1 : epsilon));
}

/** Share of a language's internet users that a property's footprint reaches (1 if national). */
export const footprintCoverage = (base: readonly number[], weights: readonly number[]): number =>
  base.reduce((s, p, a) => s + p * weights[a]!, 0);

/** Indices of the atoms inside a set of home states (their metros included). */
export function homeAtoms(states: readonly State[]): Set<number> {
  const out = new Set<number>();
  METROS.forEach((m, i) => {
    if (states.includes(METRO_STATE[m])) out.add(i);
  });
  STATES.forEach((s, j) => {
    if (states.includes(s)) out.add(METROS.length + j);
  });
  return out;
}

/** A property's place distribution for one language: the base, re-weighted toward its home states. */
export function footprintDist(base: readonly number[], cur: Curated, epsilon: number): number[] {
  const fp = cur.footprint;
  if (fp.national || fp.unknown || fp.states.length === 0) return [...base];
  const home = homeAtoms(fp.states);
  const w = base.map((p, a) => p * (home.has(a) ? 1 : epsilon));
  const t = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / t);
}

/** Share of a distribution's users in the 8 metros after a metro skew k. */
export function skewedMetroShare(dist: readonly number[], k: number): number {
  let m = 0;
  for (let a = 0; a < METROS.length; a++) m += dist[a]!;
  return (k * m) / (1 + (k - 1) * m);
}

export function mixMetroShare(shares: LanguageShares, dists: Partial<Record<LanguageKey, number[]>>, k: number): number {
  let s = 0;
  for (const key of LANGUAGE_KEYS) {
    const w = shares[key] ?? 0;
    const d = dists[key];
    if (w > 0 && d) s += w * skewedMetroShare(d, k);
  }
  return s;
}

/** Solve for the k that puts `target` of a property's users in the metros (bisection on log k). */
export function solveMetroSkew(shares: LanguageShares, dists: Partial<Record<LanguageKey, number[]>>, target: number): number {
  let lo = Math.log(0.01);
  let hi = Math.log(1000);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (mixMetroShare(shares, dists, Math.exp(mid)) < target) lo = mid;
    else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}

/** Default CTV skew from two benchmarks: odds ratio of the CTV big-city share over the internet one. */
export function defaultCtvSkew(rules: Rules): number {
  const s = rules.geo.ctvMetroSkew.ctvShareInBigCities.value;
  const m = rules.geo.ctvMetroSkew.internetShareInBigCities.value;
  return (s * (1 - m)) / (m * (1 - s));
}

// ---------------------------------------------------------------------------------------------
// Audience: gender, age, under-18, income
// ---------------------------------------------------------------------------------------------

const logit = (p: number) => Math.log(p / (1 - p));
const expit = (x: number) => 1 / (1 + Math.exp(-x));
/** Percentages with one decimal that add to exactly 100.0 (largest remainder on 1,000 tenths). */
export const tenths = (weights: readonly number[]): number[] => largestRemainder(weights, 1000).map((x) => x / 10);
const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const norm = (xs: readonly number[]) => {
  const t = xs.reduce((a, b) => a + b, 0);
  return xs.map((x) => x / t);
};

export interface WeightedEnv {
  env: Environment;
  mau: number;
}

const mauWeighted = (envs: readonly WeightedEnv[], f: (env: Environment) => number): number => {
  const total = envs.reduce((a, e) => a + e.mau, 0);
  return envs.reduce((a, e) => a + e.mau * f(e.env), 0) / total;
};

const primaryOf = (cur: Curated) => cur.categories.find((c) => c.role === "primary")!.category;
const secondariesOf = (cur: Curated) => cur.categories.filter((c) => c.role === "secondary").map((c) => c.category);

export interface GenderResult {
  pct: number[];
  /** Male share of users with a known gender, before the property's own evidence (for the check). */
  modelMale: number;
  male: number;
  unknownPct: number;
  confidence: Confidence;
  method: string;
  refs: string[];
}

export function genderModel(cur: Curated, envs: readonly WeightedEnv[], rules: Rules, useTilts = true): GenderResult {
  const g = rules.gender;
  const p0 = mauWeighted(envs, (e) => g.baseMale[e].value);
  const u = mauWeighted(envs, (e) => g.unknownPct[e]);
  const tilt = useTilts
    ? g.categoryTilt[primaryOf(cur)] +
      g.secondaryWeight * mean(secondariesOf(cur).map((c) => g.categoryTilt[c])) +
      g.affinityWeight * mean(cur.affinities.map((a) => g.affinityTilt[a.affinity]))
    : 0;
  const modelMale = expit(logit(p0) + tilt);
  const ev = cur.evidence.gender;
  const male = ev ? expit((1 - g.evidenceWeight) * logit(modelMale) + g.evidenceWeight * logit(ev.male)) : modelMale;
  const pct = tenths([(100 - u) * male, (100 - u) * (1 - male), u]);
  const envRefs = [...new Set(envs.flatMap((e) => g.baseMale[e.env].refs))];
  const base = [...new Set(envs.map((e) => g.baseMale[e.env].label))].join("; ");
  let method = `Benchmark ${Math.round(p0 * 100)}% male (${base}), shifted for its categories and affinities to ${Math.round(modelMale * 100)}%`;
  method += ev
    ? `, then averaged with the property's own figure, ${Math.round(ev.male * 100)}% male (${ev.label}).`
    : ". No published split for this property.";
  method += ` ${Math.round(u)}% unknown (${g.unknownNote.toLowerCase().replace(/\.$/, "")}).`;
  return {
    pct,
    modelMale,
    male,
    unknownPct: u,
    confidence: ev && !ev.weak ? "Medium" : "Low",
    method,
    refs: [...envRefs, ...(ev?.refs ?? [])],
  };
}

/** Convert a published age split (any bands) to the brief's 5 adult bands plus an under-18 share. */
export function convertAgeBands(bands: readonly { from: number; to: number; pct: number }[]): { adults: number[]; under18: number } {
  const out = [0, 0, 0, 0, 0];
  let under18 = 0;
  let total = 0;
  const bandOf = (age: number) => (age <= 24 ? 0 : age <= 34 ? 1 : age <= 44 ? 2 : age <= 54 ? 3 : 4);
  for (const b of bands) {
    const years = b.to - b.from + 1;
    total += b.pct;
    for (let age = b.from; age <= b.to; age++) {
      const share = b.pct / years;
      if (age < 18) under18 += share;
      else out[bandOf(age)]! += share;
    }
  }
  return { adults: norm(out), under18: under18 / total };
}

export interface AgeResult {
  pct: number[];
  modelDist: number[];
  dist: number[];
  under18: { share: number; confidence: Confidence; method: string; refs: string[] } | null;
  confidence: Confidence;
  method: string;
  refs: string[];
}

export function ageModel(cur: Curated, envs: readonly WeightedEnv[], rules: Rules): AgeResult {
  const a = rules.age;
  const mobile = norm(a.mobileBase.pct);
  const pop = norm(a.populationAdults.pct);
  const ctv = mobile.map((x, i) => (1 - a.ctvPopulationWeight) * x + a.ctvPopulationWeight * pop[i]!);
  const total = envs.reduce((s, e) => s + e.mau, 0);
  const base = [0, 1, 2, 3, 4].map((i) => envs.reduce((s, e) => s + (e.mau / total) * (e.env === "CTV" ? ctv[i]! : mobile[i]!), 0));
  const logMult = (v: readonly number[] | undefined, i: number) => Math.log(v?.[i] ?? 1);
  const modelDist = norm(
    base.map((b, i) => {
      const l =
        logMult(a.categoryMult[primaryOf(cur)], i) +
        a.secondaryWeight * mean(secondariesOf(cur).map((c) => logMult(a.categoryMult[c], i))) +
        a.affinityWeight * mean(cur.affinities.map((x) => logMult(a.affinityMult[x.affinity], i)));
      return b * Math.exp(l);
    }),
  );
  const ev = cur.evidence.age;
  const conv = ev ? convertAgeBands(ev.bands) : null;
  const dist = conv ? norm(modelDist.map((x, i) => (1 - a.evidenceWeight) * x + a.evidenceWeight * conv.adults[i]!)) : modelDist;
  const hasCtv = envs.some((e) => e.env === "CTV");
  let method = hasCtv
    ? "Facebook age mix for phones and web, averaged with the adult population for TV screens (MAU-weighted), then adjusted for its categories and affinities."
    : "Facebook age mix of Indian users, adjusted for its categories and affinities.";
  method += ev ? ` Averaged with the property's published split (${ev.label}).` : " No published split for this property.";
  let under18: AgeResult["under18"] = null;
  if (conv) {
    under18 = {
      share: conv.under18,
      confidence: "Medium",
      method: `${Math.round(conv.under18 * 1000) / 10}% of users are under 18 in the published split (${ev!.label}).`,
      refs: ev!.refs,
    };
  } else if (cur.evidence.under18) {
    const u = cur.evidence.under18;
    under18 = { share: u.share, confidence: "Low", method: u.label, refs: u.refs };
  }
  return {
    pct: tenths(dist),
    modelDist,
    dist,
    under18,
    confidence: ev ? "Medium" : "Low",
    method,
    refs: [...a.mobileBase.refs, ...(hasCtv ? a.populationAdults.refs : []), ...(ev?.refs ?? [])],
  };
}

/** India's mix of people by monthly household income band (INCOME_BANDS order: Premium … Value). */
export function nationalIncome(rules: Rules): { mix: number[]; cpiFactor: number; thresholds: number[] } {
  const c = rules.income.classes;
  const shares = c.fy21.map((x, i) => x + c.fy26Weight * (c.fy31[i]! - x));
  const cpiFactor = rules.income.cpi.ratesPct.reduce((f, r) => f * (1 + r / 100), 1);
  const t = c.thresholdsLakh.map((x) => x * cpiFactor);
  const bounds: [number, number][] = [
    [0, t[0]!],
    [t[0]!, t[1]!],
    [t[1]!, t[2]!],
    [t[2]!, Infinity],
  ];
  const alpha = rules.income.paretoAlpha;
  const edges = [0, ...rules.income.bandEdgesLakh, Infinity]; // Value, Lower-Middle, Middle, Upper-Middle, Premium
  const asc = [0, 0, 0, 0, 0];
  bounds.forEach(([L, U], ci) => {
    const share = shares[ci]!;
    const cdf = (x: number): number => {
      if (x <= L) return 0;
      if (x >= U) return 1;
      if (L === 0) return x / U; // the bottom class lies wholly below the first band edge; shape is irrelevant
      const lo = L ** -alpha;
      const hi = U === Infinity ? 0 : U ** -alpha;
      return (lo - x ** -alpha) / (lo - hi);
    };
    for (let j = 0; j < 5; j++) asc[j]! += share * (cdf(edges[j + 1]!) - cdf(edges[j]!));
  });
  return { mix: norm([...asc].reverse()), cpiFactor, thresholds: t };
}

/** Exponential tilt toward richer bands; rank 4 = Premium … 0 = Value. */
export const tiltIncome = (mix: readonly number[], t: number): number[] => norm(mix.map((p, i) => p * Math.exp(t * (4 - i))));

export interface IncomeResult {
  pct: number[];
  overall: number[];
  metro: number[];
  nonMetro: number[];
  tilt: number;
  method: string;
  refs: string[];
}

/**
 * Income tilt of each place: metros and places with more internet subscriptions per person lean
 * richer. Centred on all internet users, so India as a whole keeps (approximately) the PRICE mix.
 */
export function atomIncomeTilts(gb: GeoBase, geo: Geo, rules: Rules): number[] {
  const r = rules.income.tilt;
  const dBar = geo.india.internetPer100 / 100;
  const raw = gb.density.map((d, a) => (a < METROS.length ? r.metroGamma : 0) + r.stateDensityDelta * Math.log(Math.max(d, 1e-6) / dBar));
  const total = gb.allUsers.reduce((s, x) => s + x, 0);
  const c = raw.reduce((s, t, a) => s + (gb.allUsers[a]! / total) * t, 0);
  return raw.map((t) => t - c);
}

export function incomeModel(
  cur: Curated,
  envs: readonly WeightedEnv[],
  englishShare: number,
  /** Share of the property's users in each atom (all languages, before any screen skew). */
  placeDist: readonly number[],
  /** Metro share of its users as seen from its lead screen. */
  metroShare: number,
  atomTilt: readonly number[],
  national: readonly number[],
  rules: Rules,
): IncomeResult {
  const r = rules.income.tilt;
  const ctvShare = mauWeighted(envs, (env) => (env === "CTV" ? 1 : 0));
  const finance = primaryOf(cur) === "Finance" ? 1 : 0;
  const affinity = rules.income.affinityWeight * mean(cur.affinities.map((a) => rules.income.affinityTilt[a.affinity] ?? 0));
  const tilt = r.englishBeta * englishShare + r.ctvBeta * ctvShare + r.financeBeta * finance + affinity;
  const accumulate = (from: number, to: number) => {
    const acc = [0, 0, 0, 0, 0];
    let w = 0;
    for (let a = from; a < to; a++) {
      const p = placeDist[a]!;
      if (p <= 0) continue;
      w += p;
      const mix = tiltIncome(national, atomTilt[a]! + tilt);
      for (let b = 0; b < 5; b++) acc[b]! += p * mix[b]!;
    }
    return w > 0 ? acc.map((x) => x / w) : tiltIncome(national, (from === 0 ? r.metroGamma : 0) + tilt);
  };
  const metro = accumulate(0, METROS.length);
  const nonMetro = accumulate(METROS.length, ATOMS.length);
  const blended = metro.map((m, i) => metroShare * m + (1 - metroShare) * nonMetro[i]!);
  const parts: string[] = [];
  if (englishShare > 0.005) parts.push(`${Math.round(englishShare * 100)}% English-language users`);
  if (ctvShare > 0.005) parts.push(`${Math.round(ctvShare * 100)}% of MAU on TV screens`);
  if (finance) parts.push("a finance focus");
  if (affinity > 0.001) parts.push("affluent affinities");
  if (affinity < -0.001) parts.push("a student audience (tilted poorer)");
  const method =
    "India's income mix (PRICE classes for FY26 in 2025-26 prices, RBI CPI) adjusted for where its users live: metros and states with more internet subscriptions per person lean richer. " +
    (parts.length ? `Then tilted toward richer bands for ${parts.join(", ")}.` : "No further property tilt.") +
    ` ${Math.round(metroShare * 100)}% of its users are in the 8 metros.`;
  return {
    pct: tenths(blended),
    overall: blended,
    metro,
    nonMetro,
    tilt,
    method,
    refs: [...rules.income.classes.refs, ...rules.income.cpi.refs, "B2-TRAI"],
  };
}

// ---------------------------------------------------------------------------------------------
// Assembly
// ---------------------------------------------------------------------------------------------

export interface ModelInputs {
  csv: readonly CsvRow[];
  curated: readonly Curated[];
  idx: RefIndex;
  rules: Rules;
  geo: Geo;
}

export interface ModelDiagnostics {
  /** Per property: language mix before its anchor, gender and age before its own evidence. */
  unanchored: Record<string, LanguageShares>;
  modelMale: Record<string, number>;
  modelAge: Record<string, number[]>;
  defaultCtvSkew: number;
  national: number[];
  cpiFactor: number;
  thresholds: number[];
  geoBase: GeoBase;
}

const r6 = (x: number) => round(x, 6);
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function buildProperties(input: ModelInputs, options: { genderTilts?: boolean } = {}): {
  properties: Property[];
  stats: TypeStats[];
  outliers: Map<number, OutlierInfo>;
  diag: ModelDiagnostics;
} {
  const { csv, curated, idx, rules, geo } = input;
  const { stats, outliers } = priceStats(csv, rules);
  const bases = languageBases(rules, geo);
  const gb = geoBase(geo, rules);
  const national = nationalIncome(rules);
  const atomTilt = atomIncomeTilts(gb, geo, rules);
  const kCtv = defaultCtvSkew(rules);
  const byRow = new Map(csv.map((r) => [r.row, r]));
  const templatedTypes = new Map(stats.filter((s) => s.templated).map((s) => [s.csvType, s]));
  const diag: ModelDiagnostics = {
    unanchored: {},
    modelMale: {},
    modelAge: {},
    defaultCtvSkew: kCtv,
    national: national.mix,
    cpiFactor: national.cpiFactor,
    thresholds: national.thresholds,
    geoBase: gb,
  };

  const properties = curated.map((cur): Property => {
    const computedFlags: Flag[] = [];
    // Screens (one per CSV row) before the metro skew, which needs the language geography.
    const pre = cur.surfaces.map((s) => {
      const row = byRow.get(s.row);
      if (!row) throw new Error(`${cur.id}: CSV row ${s.row} does not exist`);
      const out = outliers.get(s.row) ?? null;
      const effective = out ? out.cap : row.cpm;
      const tpl = templatedTypes.get(row.type);
      const isTemplated = !!tpl && row.cpm === tpl.modeValue;
      if (out) {
        computedFlags.push({
          kind: "cpm-outlier",
          label: "CPM outlier, capped",
          detail: `Row ${s.row}: ₹${row.cpm} is far above the ${row.type} median of ₹${out.median} (robust z ${out.robustZ}). Filters, sorting, averages and budgets use ₹${out.cap}; the original stays visible.`,
        });
      }
      if (isTemplated) {
        computedFlags.push({
          kind: "cpm-templated",
          label: "Rate looks templated",
          detail: `Row ${s.row}: ${Math.round(tpl.modeShare * tpl.n)} of ${tpl.n} ${row.type} rows are exactly ₹${tpl.modeValue}, which looks like a placeholder rate card. Kept as given, confidence Low.`,
        });
      }
      const cpmProv = out
        ? provenance(idx, "estimated", "R-CPM-OUT", `Capped at the robust upper limit for ${row.type} (median ₹${out.median} + 3.5 × MAD/0.6745, rounded down to ₹5).`, "Low", [CSV_REF])
        : provenance(
            idx,
            "known",
            isTemplated ? "R-CPM-TPL" : "R-CPM",
            isTemplated ? "As given in the CSV, but most web rows share this exact rate, so it may be a placeholder." : "As given in the CSV rate card.",
            isTemplated ? "Low" : "High",
            [CSV_REF],
          );
      const floor = floorFor(effective, row.cpm, s.environment, rules);
      const ratio = s.mau.reference ? round(row.mau / s.mau.reference, 2) : null;
      const surface: Omit<Surface, "metroSkew"> = {
        id: `${cur.id}-r${s.row}`,
        csvRow: s.row,
        csvName: row.name,
        csvType: row.type,
        environment: {
          value: s.environment,
          prov: provenance(
            idx,
            "known",
            "R-ENV",
            s.environmentNote,
            s.environmentFromCsv ? "Medium" : idx.confidence(s.refs),
            s.environmentFromCsv ? [CSV_REF, ...s.refs] : s.refs,
          ),
        },
        platforms: {
          value: s.platforms,
          prov: provenance(
            idx,
            "known",
            "R-PLATFORM",
            s.platformsFromCsv ? "From the CSV type; the store listings could not be checked." : "Where the product is published (app stores, website, TV app stores).",
            s.platformsFromCsv ? "Medium" : idx.confidence(s.refs),
            s.platformsFromCsv ? [CSV_REF, ...s.refs] : s.refs,
          ),
        },
        mediaTypes: {
          value: s.media,
          prov: provenance(
            idx,
            s.mediaAssumed || s.mediaInferred ? "estimated" : "known",
            "R-MEDIA",
            s.mediaNote,
            s.mediaAssumed ? "Low" : s.mediaInferred ? "Medium" : minConfidence(idx.confidence(s.refs), "Medium"),
            s.refs.length ? s.refs : [CSV_REF],
          ),
        },
        cpm: { original: row.cpm, effective, outlier: out, prov: cpmProv },
        floor: {
          value: floor,
          prov: provenance(
            idx,
            "estimated",
            "R-FLOOR",
            `${Math.round(rules.floor.ratios[s.environment] * 100)}% of the ${out ? "capped " : ""}CPM for ${s.environment}, rounded down to ₹${rules.floor.roundDownTo}. No property publishes floors.`,
            "Low",
            [CSV_REF],
          ),
        },
        mau: {
          csv: row.mau,
          value: row.mau,
          check: { verdict: s.mau.verdict, reference: s.mau.reference, referenceLabel: s.mau.referenceLabel, ratio, note: s.mau.note },
          prov: provenance(idx, "known", "R-MAU", `As given in the CSV. Check: ${s.mau.verdict}. ${rules.mau.text[s.mau.verdict]}`, rules.mau.confidence[s.mau.verdict], [
            CSV_REF,
            ...s.mau.refs,
          ]),
        },
      };
      return { surface, cur: s };
    });

    // Lead screen for the whole property: largest MAU, then cheaper, then CSV order.
    const lead = [...pre].sort(
      (a, b) => b.surface.mau.value - a.surface.mau.value || a.surface.cpm.effective - b.surface.cpm.effective || a.surface.csvRow - b.surface.csvRow,
    )[0]!;
    const envs: WeightedEnv[] = pre.map((p) => ({ env: p.surface.environment.value, mau: p.surface.mau.value }));

    // Language mix and geography.
    const fpw = footprintWeights(cur, rules.geo.footprintEpsilon);
    const lm = languageMix(cur, lead.surface.environment.value, rules, bases, (key) => footprintCoverage(gb.dist[key], fpw));
    diag.unanchored[cur.id] = lm.unanchored;
    const dists: Partial<Record<LanguageKey, number[]>> = {};
    for (const key of LANGUAGE_KEYS) {
      if ((lm.shares[key] ?? 0) > 0) dists[key] = footprintDist(gb.dist[key], cur, rules.geo.footprintEpsilon);
    }
    const placeDist = ATOMS.map((_, a) => LANGUAGE_KEYS.reduce((s, key) => s + (lm.shares[key] ?? 0) * (dists[key]?.[a] ?? 0), 0));

    // Metro skew per screen.
    const surfaces: Surface[] = pre.map(({ surface, cur: s }) => {
      let metroSkew: Surface["metroSkew"];
      if (s.metroShare) {
        const k = solveMetroSkew(lm.shares, dists, s.metroShare.value);
        metroSkew = {
          value: round(k, 4),
          prov: provenance(idx, "estimated", "R-SKEW", `Set so that ${Math.round(s.metroShare.value * 100)}% of this screen's users are in the 8 metros (${s.metroShare.label}).`, "Medium", s.metroShare.refs),
        };
      } else if (surface.environment.value === "CTV") {
        const b = rules.geo.ctvMetroSkew;
        metroSkew = {
          value: round(kCtv, 4),
          prov: provenance(
            idx,
            "estimated",
            "R-SKEW",
            `TV-screen users are more metro-heavy than internet users: ${Math.round(b.ctvShareInBigCities.value * 100)}% of the CTV audience lives in 1M+ cities against ${Math.round(b.internetShareInBigCities.value * 100)}% of internet users, an odds ratio of ${round(kCtv, 2)}.`,
            "Low",
            [...b.ctvShareInBigCities.refs, ...b.internetShareInBigCities.refs],
          ),
        };
      } else {
        metroSkew = {
          value: 1,
          prov: provenance(
            idx,
            "estimated",
            "R-SKEW",
            "Phone and web users are spread like internet users of the same languages: Ormax puts 10–11% of OTT users in the top 6 metros, in line with the internet base.",
            "Medium",
            ["B3-30", "B3-31", "B1-33"],
          ),
        };
      }
      return { ...surface, metroSkew };
    });
    const leadSkew = surfaces.find((s) => s.csvRow === lead.surface.csvRow)!.metroSkew.value;

    // Audience.
    const gender = genderModel(cur, envs, rules, options.genderTilts ?? true);
    diag.modelMale[cur.id] = gender.modelMale;
    const age = ageModel(cur, envs, rules);
    diag.modelAge[cur.id] = age.modelDist;
    const metroShare = mixMetroShare(lm.shares, dists, leadSkew);
    const income = incomeModel(cur, envs, lm.shares.English ?? 0, placeDist, metroShare, atomTilt, national.mix, rules);

    const geoMethod = cur.footprint.national || cur.footprint.unknown
      ? "Census 2011 speakers by state and city (scaled to 2026), times TRAI internet subscriptions per person; metros carved out of their states."
      : `Census 2011 speakers by state and city (scaled to 2026), times TRAI internet subscriptions per person; weighted toward its home states (${cur.footprint.states.join(", ")}), with ${rules.geo.footprintEpsilon}× weight elsewhere.`;

    const property: Property = {
      id: cur.id,
      name: cur.name,
      aliases: cur.aliases,
      about: cur.about,
      owner: {
        value: cur.owner.value,
        prov: provenance(idx, "known", "R-OWNER", "Owner or operator as named by the cited sources.", idx.confidence(cur.owner.refs), cur.owner.refs),
      },
      relevance: {
        value: cur.relevance.value,
        reason: cur.relevance.reason,
        prov: provenance(idx, "estimated", "R-REL", rules.relevance.verdicts[cur.relevance.value] ?? cur.relevance.value, idx.confidence(cur.relevance.refs), cur.relevance.refs),
      },
      surfaces,
      languages: cur.languages.map((l) => ({
        language: l.language,
        depth: l.depth,
        prov: provenance(
          idx,
          "known",
          "R-LANG-DEPTH",
          l.note ?? (l.depth === "core" ? "A main language of the property." : l.depth === "full" ? "A full catalogue, section or channel set in this language." : "A thin slice: a few titles, channels or pages."),
          idx.confidence(l.refs),
          l.refs,
        ),
      })),
      otherLanguages: cur.otherLanguages,
      foreignLanguages: cur.foreignLanguages ?? [],
      unclearLanguages: cur.unclearLanguages,
      categories: cur.categories.map((c) => ({
        category: c.category,
        role: c.role,
        prov: provenance(
          idx,
          "estimated",
          "R-CAT",
          c.note ?? (c.role === "primary" ? "Its main vertical." : "A real product line of the property (a vertical, licensed rights or a channel genre)."),
          idx.confidence(c.refs),
          c.refs,
        ),
      })),
      footprint: {
        value: { national: cur.footprint.national, states: cur.footprint.states, unknown: !!cur.footprint.unknown },
        prov: provenance(
          idx,
          cur.footprint.inferred || cur.footprint.unknown ? "estimated" : "known",
          "R-FOOT",
          cur.footprint.note ?? (cur.footprint.unknown ? "No evidence of where in India it is available." : cur.footprint.national ? "Available across India; no regional limits found." : "Home states from its editions and content."),
          cur.footprint.unknown ? "Low" : cur.footprint.inferred ? "Medium" : idx.confidence(cur.footprint.refs),
          cur.footprint.refs,
        ),
      },
      affinities: cur.affinities.map((a) => {
        const rule = rules.affinityRules.find((r) => r.affinity === a.affinity)!;
        return {
          affinity: a.affinity,
          prov: provenance(idx, "estimated", rule.id, a.note ? `${rule.text} ${a.note}` : rule.text, idx.confidence(a.refs), a.refs),
        };
      }),
      audience: {
        languageMix: {
          shares: Object.fromEntries(Object.entries(lm.shares).map(([k, v]) => [k, r6(v!)])),
          prov: provenance(idx, "estimated", "R-LANG", lm.method, lm.confidence, lm.refs),
        },
        geo: {
          byLanguage: Object.fromEntries(Object.entries(dists).map(([k, d]) => [k, d!.map(r6)])),
          prov: provenance(idx, "estimated", "R-GEO", geoMethod, cur.footprint.national || cur.footprint.unknown ? "Medium" : "Low", [
            ...Object.values(input.geo.refs).flat(),
            ...cur.footprint.refs,
          ]),
        },
        gender: {
          pct: gender.pct as [number, number, number],
          prov: provenance(idx, "estimated", "R-GENDER", gender.method, gender.confidence, gender.refs),
        },
        age: {
          pct: age.pct as [number, number, number, number, number],
          prov: provenance(idx, "estimated", "R-AGE", age.method, age.confidence, age.refs),
        },
        under18: age.under18
          ? {
              share: round(age.under18.share, 4),
              prov: provenance(idx, "estimated", "R-U18", age.under18.method, age.under18.confidence, age.under18.refs),
            }
          : null,
        income: {
          pct: income.pct as [number, number, number, number, number],
          metro: income.metro.map(r6) as [number, number, number, number, number],
          nonMetro: income.nonMetro.map(r6) as [number, number, number, number, number],
          prov: provenance(idx, "estimated", "R-INCOME", income.method, "Low", income.refs),
        },
      },
      flags: [...cur.flags, ...dedupeFlags(computedFlags)],
      related: cur.related,
    };
    return property;
  });
  return { properties, stats, outliers, diag };
}

function dedupeFlags(flags: Flag[]): Flag[] {
  const seen = new Set<string>();
  return flags.filter((f) => {
    const k = `${f.kind}|${f.detail}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export { capitalise, AGE_BANDS, INCOME_BANDS };
export type { Language };
