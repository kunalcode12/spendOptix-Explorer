// Oracle test: random filter combinations, checked against a deliberately naive implementation of
// the brief's rules written straight from the spec, plus the laws OR and AND must obey.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { AFFINITIES, AGE_BANDS, CATEGORIES, ENVIRONMENTS, GENDERS, INCOME_BANDS, LANGUAGES, MEDIA_TYPES, METRO_STATE, METROS, PLATFORMS, STATES } from "@/domain/enums";
import { GEO_MATCH_MIN_SHARE, emptyFilters, runFilters, selectedAtoms, type Filters } from "@/domain/filters";
import { leadSurface, placeShareFor } from "@/domain/reach";
import type { Property } from "@/domain/schema";
import { properties } from "@/lib/data";

const subset = <T extends string>(values: readonly T[], max = 3) => fc.uniqueArray(fc.constantFrom(...values), { maxLength: max });

const filtersArb: fc.Arbitrary<Filters> = fc.record({
  platforms: subset(PLATFORMS, 2),
  mediaTypes: subset(MEDIA_TYPES, 2),
  environments: subset(ENVIRONMENTS, 3),
  metros: subset(METROS, 3),
  states: subset(STATES, 2),
  nationalOnly: fc.boolean(),
  categories: subset(CATEGORIES, 2),
  languages: subset(LANGUAGES, 3),
  priceMin: fc.option(fc.constantFrom(50, 100, 150), { nil: null }),
  priceMax: fc.option(fc.constantFrom(100, 150, 200, 250, 300), { nil: null }),
  priceBasis: fc.constantFrom("floor" as const, "rate" as const),
  affinities: subset(AFFINITIES, 2),
  genders: subset(GENDERS, 2),
  ages: subset(AGE_BANDS, 2),
  incomes: subset(INCOME_BANDS, 2),
  showForeign: fc.boolean(),
  minTargetPct: fc.constant(null),
});

const has = <T,>(list: readonly T[], selected: readonly T[]) => selected.length === 0 || selected.some((x) => list.includes(x));

/** The rules written out longhand, one property at a time. */
function oracleMatches(p: Property, f: Filters): boolean {
  if (!f.showForeign && (p.relevance.value === "Foreign-focused" || p.relevance.value === "India presence not verified")) return false;
  if (!has(p.categories.map((c) => c.category), f.categories)) return false;
  if (!has(p.languages.map((l) => l.language), f.languages)) return false;
  if (!has(p.affinities.map((a) => a.affinity), f.affinities)) return false;
  const screens = p.surfaces.filter((s) => {
    const price = f.priceBasis === "floor" ? s.floor.value : s.cpm.effective;
    return (
      has(s.platforms.value, f.platforms) &&
      has(s.mediaTypes.value, f.mediaTypes) &&
      has([s.environment.value], f.environments) &&
      (f.priceMin === null || price >= f.priceMin) &&
      (f.priceMax === null || price <= f.priceMax)
    );
  });
  if (screens.length === 0) return false;
  const fp = p.footprint.value;
  if (f.nationalOnly && !fp.national) return false;
  if (f.metros.length === 0 && f.states.length === 0) return true;
  if (fp.national || fp.unknown) return true;
  const states = new Set<string>([...f.states, ...f.metros.map((m) => METRO_STATE[m])]);
  if (fp.states.some((s) => states.has(s))) return true;
  return placeShareFor(p, selectedAtoms(f), leadSurface(screens).metroSkew.value) >= GEO_MATCH_MIN_SHARE;
}

describe("filter engine against the oracle", () => {
  it("matches the longhand rules for random filters", () => {
    fc.assert(
      fc.property(filtersArb, (f) => {
        const engine = runFilters(properties, f).map((m) => m.property.id).sort();
        const oracle = properties.filter((p) => oracleMatches(p, f)).map((p) => p.id).sort();
        expect(engine).toEqual(oracle);
      }),
      { numRuns: 400, seed: 20261218 },
    );
  });

  it("adding a value to a filter (OR) never loses a property, and never lowers reach", () => {
    fc.assert(
      fc.property(filtersArb, fc.constantFrom(...LANGUAGES), fc.constantFrom(...AGE_BANDS), (f, lang, age) => {
        const before = new Map(runFilters(properties, f).map((m) => [m.property.id, m.reach.raw]));
        if (f.languages.length > 0 && !f.languages.includes(lang)) {
          const after = new Map(runFilters(properties, { ...f, languages: [...f.languages, lang] }).map((m) => [m.property.id, m.reach.raw]));
          for (const [id, r] of before) {
            expect(after.has(id)).toBe(true);
            expect(after.get(id)!).toBeGreaterThanOrEqual(r - 1e-6);
          }
        }
        if (f.ages.length > 0 && !f.ages.includes(age)) {
          const after = new Map(runFilters(properties, { ...f, ages: [...f.ages, age] }).map((m) => [m.property.id, m.reach.raw]));
          for (const [id, r] of before) expect(after.get(id)!).toBeGreaterThanOrEqual(r - 1e-6);
        }
      }),
      { numRuns: 200, seed: 7 },
    );
  });

  it("adding a filter (AND) never adds a property, and reach stays whole, ≥ 1 and ≤ MAU", () => {
    fc.assert(
      fc.property(filtersArb, fc.constantFrom(...ENVIRONMENTS), (f, env) => {
        const base = runFilters(properties, { ...f, environments: [] });
        const narrowed = runFilters(properties, { ...f, environments: [env] });
        const baseIds = new Set(base.map((m) => m.property.id));
        for (const m of narrowed) {
          expect(baseIds.has(m.property.id)).toBe(true);
          expect(Number.isInteger(m.reach.reach)).toBe(true);
          expect(m.reach.reach).toBeGreaterThanOrEqual(1);
          expect(m.reach.reach).toBeLessThanOrEqual(m.reach.mau);
        }
      }),
      { numRuns: 200, seed: 11 },
    );
  });

  it("is deterministic", () => {
    const f = { ...emptyFilters(), languages: ["Hindi" as const], metros: [...METROS] };
    expect(JSON.stringify(runFilters(properties, f))).toBe(JSON.stringify(runFilters(properties, f)));
  });
});
