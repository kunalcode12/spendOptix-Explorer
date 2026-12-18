// Invariants on the shipped dataset. The build script enforces the same rules; these tests make a
// hand-edited JSON fail too.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AFFINITIES, ATOMS, CATEGORIES, ENVIRONMENTS, LANGUAGE_KEYS, LANGUAGES, MEDIA_TYPES, PLATFORMS } from "@/domain/enums";
import { languageKeysFor } from "@/domain/reach";
import { DatasetSchema, type Provenance } from "@/domain/schema";
import { dataset, properties } from "@/lib/data";

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

function allProvenance(): Provenance[] {
  return properties.flatMap((p) => [
    p.owner.prov,
    p.relevance.prov,
    p.footprint.prov,
    p.audience.languageMix.prov,
    p.audience.geo.prov,
    p.audience.gender.prov,
    p.audience.age.prov,
    p.audience.income.prov,
    ...(p.audience.under18 ? [p.audience.under18.prov] : []),
    ...p.languages.map((l) => l.prov),
    ...p.categories.map((c) => c.prov),
    ...p.affinities.map((a) => a.prov),
    ...p.surfaces.flatMap((s) => [s.environment.prov, s.platforms.prov, s.mediaTypes.prov, s.cpm.prov, s.floor.prov, s.mau.prov, s.metroSkew.prov]),
  ]);
}

describe("dataset invariants", () => {
  it("parses against the schema", () => {
    const raw: unknown = JSON.parse(readFileSync("src/data/inventory.v1.json", "utf8"));
    expect(DatasetSchema.safeParse(raw).success).toBe(true);
  });

  it("covers every CSV row exactly once", () => {
    const rows = properties.flatMap((p) => p.surfaces.map((s) => s.csvRow)).sort((a, b) => a - b);
    expect(rows).toEqual(Array.from({ length: dataset.rows }, (_, i) => i + 1));
  });

  it("has no duplicate property ids or names", () => {
    expect(new Set(properties.map((p) => p.id)).size).toBe(properties.length);
    expect(new Set(properties.map((p) => p.name.toLowerCase())).size).toBe(properties.length);
  });

  it("keeps every split summing to 100 and every mix summing to 1", () => {
    for (const p of properties) {
      const a = p.audience;
      expect(sum(a.gender.pct)).toBeCloseTo(100, 9);
      expect(sum(a.age.pct)).toBeCloseTo(100, 9);
      expect(sum(a.income.pct)).toBeCloseTo(100, 9);
      expect(sum(a.income.metro)).toBeCloseTo(1, 4);
      expect(sum(a.income.nonMetro)).toBeCloseTo(1, 4);
      expect(sum(Object.values(a.languageMix.shares).map((v) => v ?? 0))).toBeCloseTo(1, 4);
      for (const key of LANGUAGE_KEYS) {
        const dist = a.geo.byLanguage[key];
        if (!dist) continue;
        expect(dist).toHaveLength(ATOMS.length);
        expect(sum(dist)).toBeCloseTo(1, 4);
      }
    }
  });

  it("never prices a floor above its CPM, and MAU is at least 1", () => {
    for (const p of properties) {
      for (const s of p.surfaces) {
        expect(s.floor.value).toBeLessThanOrEqual(s.cpm.effective);
        expect(s.cpm.effective).toBeLessThanOrEqual(s.cpm.original);
        expect(s.mau.value).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("uses only the canonical lists", () => {
    for (const p of properties) {
      for (const s of p.surfaces) {
        expect(ENVIRONMENTS).toContain(s.environment.value);
        for (const x of s.platforms.value) expect(PLATFORMS).toContain(x);
        for (const x of s.mediaTypes.value) expect(MEDIA_TYPES).toContain(x);
      }
      for (const l of p.languages) expect(LANGUAGES).toContain(l.language);
      for (const c of p.categories) expect(CATEGORIES).toContain(c.category);
      for (const a of p.affinities) expect(AFFINITIES).toContain(a.affinity);
    }
  });

  it("never copies a whole audience profile between properties", () => {
    const vectors = properties.map((p) => JSON.stringify([p.audience.gender.pct, p.audience.age.pct, p.audience.income.pct]));
    expect(new Set(vectors).size).toBe(properties.length);
  });

  it("never rates a modelled split High", () => {
    for (const p of properties) {
      expect(p.audience.gender.prov.confidence).not.toBe("High");
      expect(p.audience.age.prov.confidence).not.toBe("High");
      expect(p.audience.income.prov.confidence).toBe("Low");
    }
  });

  it("cites only evidence rows and rules that exist", () => {
    const evidence = new Set(dataset.evidence.map((e) => e.id));
    const rules = new Set(dataset.rules.map((r) => r.id));
    for (const prov of allProvenance()) {
      expect(rules.has(prov.ruleId), prov.ruleId).toBe(true);
      for (const id of prov.sources) expect(evidence.has(id), id).toBe(true);
      if (prov.confidence === "High") expect(prov.sources.length).toBeGreaterThan(0);
    }
  });

  it("links every evidence row to a source", () => {
    for (const e of dataset.evidence) {
      if (e.kind === "csv") continue;
      expect(e.url, e.id).toMatch(/^https?:\/\//);
    }
  });

  it("keeps users of unverified languages out of every language filter", () => {
    for (const p of properties) {
      const unknown = p.audience.languageMix.shares.Unknown ?? 0;
      if (p.languages.length === 0) expect(unknown, p.id).toBeCloseTo(1, 6);
      if (unknown > 0 && unknown < 1) expect(p.audience.languageMix.prov.method, p.id).toMatch(/not verified/);
      expect(languageKeysFor(p, LANGUAGES), p.id).not.toContain("Unknown");
      if (unknown > 0) expect(languageKeysFor(p, []), p.id).toContain("Unknown");
    }
  });

  it("reports the blind audit honestly when present: counts add up and every disagreement is resolved", () => {
    const audit = dataset.audit;
    if (!audit) return;
    const ids = new Set(properties.map((p) => p.id));
    for (const f of audit.fields) {
      expect(f.n, f.field).toBeGreaterThan(0);
      expect(f.agree, f.field).toBeLessThanOrEqual(f.n);
    }
    const misses = audit.fields.reduce((s, f) => s + (f.n - f.agree), 0);
    expect(audit.disagreements).toHaveLength(misses);
    for (const d of audit.disagreements) {
      expect(ids.has(d.propertyId), d.propertyId).toBe(true);
      expect(d.resolution.trim().length, `${d.propertyId} ${d.field}`).toBeGreaterThan(10);
    }
  });
});
