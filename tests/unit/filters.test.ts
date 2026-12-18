import { describe, expect, it } from "vitest";
import { LANGUAGES } from "@/domain/enums";
import {
  TEST_BRIEF_FILTERS,
  clearAll,
  countMatches,
  emptyFilters,
  hiddenForeignCount,
  isHiddenByDefault,
  optionCounts,
  relaxations,
  runFilters,
  type Filters,
} from "@/domain/filters";
import { propertyMau } from "@/domain/reach";
import { sortMatches } from "@/domain/sort";
import { summarize } from "@/domain/summary";
import { properties } from "@/lib/data";

const ids = (f: Filters) => runFilters(properties, f).map((m) => m.property.id);
const f = (patch: Partial<Filters>): Filters => ({ ...emptyFilters(), ...patch });

describe("rule 1: OR inside a filter, AND across filters", () => {
  it("OR: two languages match the union of each language alone", () => {
    const tamil = new Set(ids(f({ languages: ["Tamil"] })));
    const telugu = new Set(ids(f({ languages: ["Telugu"] })));
    const both = new Set(ids(f({ languages: ["Tamil", "Telugu"] })));
    expect(both).toEqual(new Set([...tamil, ...telugu]));
  });

  it("AND: two filters match the intersection of each filter alone", () => {
    const hindi = new Set(ids(f({ languages: ["Hindi"] })));
    const ctv = new Set(ids(f({ environments: ["CTV"] })));
    const both = ids(f({ languages: ["Hindi"], environments: ["CTV"] }));
    expect(new Set(both)).toEqual(new Set([...hindi].filter((x) => ctv.has(x))));
  });

  it("screen filters must hold on the same screen", () => {
    // JioHotstar's mobile screen is cheap and its CTV screen is dearer: CTV below the CTV floor must not match.
    const jio = properties.find((p) => p.id === "jiohotstar")!;
    const ctv = jio.surfaces.find((s) => s.environment.value === "CTV")!;
    const ott = jio.surfaces.find((s) => s.environment.value === "OTT")!;
    expect(ott.floor.value).toBeLessThan(ctv.floor.value);
    const cap = ott.floor.value;
    expect(ids(f({ environments: ["CTV"], priceMax: cap }))).not.toContain("jiohotstar");
    expect(ids(f({ environments: ["OTT"], priceMax: cap }))).toContain("jiohotstar");
  });
});

describe("audience filters rescale reach and never remove a property", () => {
  it("gender, age and income keep the property list", () => {
    const base = ids(f({}));
    expect(ids(f({ genders: ["Female"] }))).toEqual(base);
    expect(ids(f({ ages: ["55+"] }))).toEqual(base);
    expect(ids(f({ incomes: ["Premium"] }))).toEqual(base);
  });

  it("an audience filter never raises reach", () => {
    const all = runFilters(properties, f({}));
    const women = new Map(runFilters(properties, f({ genders: ["Female"] })).map((m) => [m.property.id, m.reach.reach]));
    for (const m of all) expect(women.get(m.property.id)!).toBeLessThanOrEqual(m.reach.reach);
  });

  it("affinity selects properties", () => {
    const cricket = ids(f({ affinities: ["Cricket fans"] }));
    expect(cricket.length).toBeGreaterThan(0);
    expect(cricket.length).toBeLessThan(ids(f({})).length);
  });
});

describe("reach", () => {
  it("unfiltered reach equals the property's India MAU", () => {
    for (const m of runFilters(properties, f({ showForeign: true }))) expect(m.reach.reach).toBe(propertyMau(m.property));
  });

  it("is a whole number, at least 1 and at most the MAU, and the metro bar adds up", () => {
    const m = runFilters(properties, { ...TEST_BRIEF_FILTERS, showForeign: true });
    for (const x of m) {
      expect(Number.isInteger(x.reach.reach)).toBe(true);
      expect(x.reach.reach).toBeGreaterThanOrEqual(1);
      expect(x.reach.reach).toBeLessThanOrEqual(x.reach.mau);
      expect(x.reach.metro.reduce((a, b) => a + b, 0) + x.reach.rest).toBe(x.reach.reach);
    }
  });

  it("an all-metro place filter puts nothing in the rest of India", () => {
    for (const m of runFilters(properties, TEST_BRIEF_FILTERS)) expect(m.reach.rest).toBe(0);
  });
});

describe("the brief's test brief", () => {
  const matches = sortMatches(runFilters(properties, TEST_BRIEF_FILTERS), { key: "reach", dir: "desc" });

  it("returns properties, led by JioHotstar", () => {
    expect(matches.length).toBeGreaterThanOrEqual(5);
    expect(matches[0]!.property.id).toBe("jiohotstar");
  });

  it("keeps every result inside the brief: video on App, OTT or CTV, floor ≤ ₹250, Hindi or English", () => {
    for (const m of matches) {
      expect(m.property.languages.some((l) => l.language === "Hindi" || l.language === "English")).toBe(true);
      for (const s of m.surfaces) {
        expect(s.mediaTypes.value).toContain("Video");
        expect(["App", "OTT", "CTV"]).toContain(s.environment.value);
        expect(s.floor.value).toBeLessThanOrEqual(250);
      }
    }
  });

  it("hides foreign-focused properties by default", () => {
    for (const m of matches) expect(isHiddenByDefault(m.property)).toBe(false);
  });
});

describe("data quality expectations", () => {
  it("JioHotstar appears for Tamil and for Telugu", () => {
    expect(ids(f({ languages: ["Tamil"] }))).toContain("jiohotstar");
    expect(ids(f({ languages: ["Telugu"] }))).toContain("jiohotstar");
  });

  it("Aaj Tak's app and website are one property", () => {
    const aajTak = properties.filter((p) => /aaj ?tak/i.test(p.name));
    expect(aajTak).toHaveLength(1);
    expect(aajTak[0]!.surfaces.length).toBe(2);
  });

  it("hidden properties are counted and come back with showForeign", () => {
    const hidden = hiddenForeignCount(properties, f({}));
    expect(hidden).toBe(properties.filter(isHiddenByDefault).length);
    expect(countMatches(properties, f({ showForeign: true }))).toBe(countMatches(properties, f({})) + hidden);
  });
});

describe("rule 2: options never disappear and show true counts", () => {
  it("every language option has a count equal to choosing it alone", () => {
    const draft = f({ environments: ["CTV"] });
    const counts = optionCounts(properties, draft);
    for (const lang of LANGUAGES) expect(counts.languages[lang]).toBe(countMatches(properties, { ...draft, languages: [lang] }));
  });
});

describe("rule 4: true count and average CPM", () => {
  it("summary matches the rows", () => {
    const m = runFilters(properties, TEST_BRIEF_FILTERS);
    const s = summarize(m);
    expect(s.count).toBe(m.length);
    expect(s.avgCpm).toBeCloseTo(m.reduce((a, x) => a + x.reach.lead.cpm.effective, 0) / m.length, 9);
  });
});

describe("rule 6: the empty state names a filter to loosen", () => {
  it("each suggested change brings back exactly the count it shows", () => {
    const empty = f({ languages: ["Odia"], environments: ["CTV"], priceMax: 100 });
    expect(countMatches(properties, empty)).toBe(0);
    const relax = relaxations(properties, empty);
    expect(relax.length).toBeGreaterThan(0);
    for (const r of relax) {
      expect(r.count).toBeGreaterThan(0);
      expect(countMatches(properties, r.next)).toBe(r.count);
      expect(r.label).toMatch(/Language|Environment|Floor|ceiling/);
    }
  });

  it("clear all keeps the hidden-properties view setting", () => {
    expect(clearAll(f({ languages: ["Hindi"], showForeign: true }))).toEqual(f({ showForeign: true }));
  });
});
