// "Analyze my choices": the plan facts, the template read-out and the number guard that keeps any
// AI read-out to numbers the app computed.
import { describe, expect, it } from "vitest";
import { TEST_BRIEF_FILTERS, emptyFilters, runFilters, type Filters } from "@/domain/filters";
import { compact, inr } from "@/domain/format";
import {
  AnalyzeResponseSchema,
  CONFIDENCE_WEIGHT,
  InsightsSchema,
  allowedNumbers,
  checkInsights,
  confidenceLabel,
  normaliseNumber,
  planFacts,
  ruleInsights,
  usesOnlyKnownNumbers,
  type Insights,
} from "@/domain/insights";
import { buildPlan, type Allocation } from "@/domain/plan";
import { properties, propertyById } from "@/lib/data";

const NAMES: ReadonlyMap<string, string> = new Map(properties.map((p) => [p.id, p.name]));
const lookup = (id: string) => propertyById.get(id);

function factsFor(ids: readonly string[], f: Filters, budget: number | null = null, allocation: Allocation = "equal") {
  const plan = buildPlan(ids, runFilters(properties, f), NAMES, f, budget, allocation);
  return { plan, facts: planFacts(plan, lookup) };
}

const testBriefIds = () => runFilters(properties, TEST_BRIEF_FILTERS).map((m) => m.property.id);
const lines = (x: Insights) => [x.headline, x.summary, ...x.strengths, ...x.watchouts, ...x.suggestions];

describe("plan facts", () => {
  it("formats the plan's own numbers once", () => {
    const ids = testBriefIds().slice(0, 3);
    const { plan, facts } = factsFor(ids, TEST_BRIEF_FILTERS, 1_000_000);
    expect(facts.properties).toBe(3);
    expect(facts.budget).toBe("₹10,00,000");
    expect(facts.allocation).toBe("split equally");
    expect(facts.combinedReach).toBe(compact(plan.combinedReach));
    expect(facts.uniqueReach).toBe(`${compact(plan.uniqueMin)}–${compact(plan.uniqueMax)}`);
    expect(facts.impressions).toBe(compact(plan.impressions));
    expect(facts.rows.map((r) => r.name)).toEqual(plan.rows.map((r) => r.name));
    expect(facts.rows.every((r) => r.budget !== null && r.impressionsPerPerson !== null)).toBe(true);
    const biggest = plan.rows.reduce((a, b) => (b.reach > a.reach ? b : a));
    expect(facts.largest?.name).toBe(biggest.name);
    const cheapest = plan.rows.reduce((a, b) => (b.cpm < a.cpm ? b : a));
    expect(facts.lowestCpm).toEqual({ name: cheapest.name, cpm: inr(cheapest.cpm) });
    expect(facts.filters).toEqual(plan.filters);
  });

  it("weights confidence by reach: High 1, Medium 0.65, Low 0.35", () => {
    const ids = runFilters(properties, emptyFilters()).map((m) => m.property.id).slice(0, 6);
    const { plan, facts } = factsFor(ids, emptyFilters());
    const expected = Math.round((100 * plan.rows.reduce((s, r) => s + r.reach * CONFIDENCE_WEIGHT[r.confidence], 0)) / plan.combinedReach);
    expect(facts.confidence.score).toBe(expected);
    expect(facts.confidence.label).toBe(confidenceLabel(expected));
    expect([confidenceLabel(75), confidenceLabel(74), confidenceLabel(50), confidenceLabel(49)]).toEqual(["Solid", "Fair", "Fair", "Shaky"]);
  });

  it("names related properties as overlaps and keeps out-of-filter picks apart", () => {
    const { facts } = factsFor(["jiohotstar", "jiotv-plus", "jio-set-top-box"], emptyFilters());
    const pairs = facts.overlaps.map((o) => [o.a, o.b].sort().join(" + ")).sort();
    expect(pairs).toEqual(["Jio Set-Top Box + JioTV+", "JioHotstar + JioTV+"]);

    const outside = factsFor(["jiohotstar", "learncbse"], TEST_BRIEF_FILTERS);
    expect(outside.facts.properties).toBe(1);
    expect(outside.facts.outsideFilters).toEqual([NAMES.get("learncbse")]);
  });
});

describe("template read-out", () => {
  it("says when nothing in the shortlist matches", () => {
    const { facts } = factsFor(["learncbse"], TEST_BRIEF_FILTERS);
    const x = ruleInsights(facts);
    expect(x.headline).toBe("None of your shortlisted properties match the applied filters.");
    expect(x.watchouts).toEqual([`Outside your filters: ${NAMES.get("learncbse")}.`]);
  });

  it("reads one property, then asks for a budget and a second screen", () => {
    const { facts } = factsFor(["jiohotstar"], TEST_BRIEF_FILTERS);
    const x = ruleInsights(facts);
    expect(x.headline).toMatch(/^JioHotstar alone reaches about .+ people in your filters\.$/);
    expect(x.suggestions).toContain("Enter a total budget to see impressions and the split per property.");
    expect(x.suggestions.some((s) => s.startsWith("Add a second property"))).toBe(true);
  });

  it("flags overlap, concentration and frequency, and suggests what to change", () => {
    const { facts } = factsFor(["jiohotstar", "jiotv-plus"], emptyFilters(), 5_000_000);
    const x = ruleInsights(facts);
    expect(x.headline).toMatch(/^2 properties reach .+ of them different people\.$/);
    expect(x.watchouts.some((w) => w.includes("JioHotstar and JioTV+ are related"))).toBe(true);
    expect(x.suggestions).toContain("Report the unique range, not the combined reach, since related properties share users.");
    expect(x.suggestions).toContain("Try splitting by reach so budget follows where the people are.");
  });

  it("uses only numbers from the facts, so it passes its own guard", () => {
    const all = testBriefIds();
    const cases: [readonly string[], Filters, number | null, Allocation][] = [
      [all, TEST_BRIEF_FILTERS, 2_500_000, "reach"],
      [all.slice(0, 3), TEST_BRIEF_FILTERS, 1_000_000, "equal"],
      [["jiohotstar"], TEST_BRIEF_FILTERS, null, "equal"],
      [["jiohotstar", "jiotv-plus", "learncbse"], emptyFilters(), 750_000, "equal"],
      [runFilters(properties, emptyFilters()).map((m) => m.property.id).slice(0, 8), emptyFilters(), 12_345_678, "reach"],
    ];
    for (const [ids, f, budget, allocation] of cases) {
      const { facts } = factsFor(ids, f, budget, allocation);
      const x = ruleInsights(facts);
      const allowed = allowedNumbers(facts);
      for (const line of lines(x)) expect(usesOnlyKnownNumbers(line, allowed), line).toBe(true);
      expect(checkInsights(x, facts)).toEqual({ insights: x, dropped: 0 });
      for (const list of [x.strengths, x.watchouts, x.suggestions]) expect(list.length).toBeLessThanOrEqual(4);
    }
  });
});

describe("number guard for the AI read-out", () => {
  const { facts } = factsFor(testBriefIds().slice(0, 3), TEST_BRIEF_FILTERS, 1_000_000);
  const allowed = allowedNumbers(facts);

  it("treats Indian and Western grouping, and trailing zeros, as the same number", () => {
    expect(normaliseNumber("10,00,000")).toBe("1000000");
    expect(normaliseNumber("1,000,000")).toBe("1000000");
    expect(normaliseNumber("4.20")).toBe("4.2");
    expect(usesOnlyKnownNumbers(`A budget of ${facts.budget} reaches ${facts.combinedReach}.`, allowed)).toBe(true);
    expect(usesOnlyKnownNumbers("Expect a 3.7× lift and 41,000 clicks.", allowed)).toBe(false);
  });

  it("rejects a headline or summary with an unknown number, and drops such list items", () => {
    const good: Insights = {
      headline: `**Three properties** reach ${facts.combinedReach}.`,
      summary: `Budget ${facts.budget}, split equally.`,
      strengths: [`${facts.lowestCpm!.name} is cheapest at ${facts.lowestCpm!.cpm}.`, "Clicks will rise 37%."],
      watchouts: ["  Reach   is   `estimated`.  "],
      suggestions: ["a", "b", "c", "d", "e"],
    };
    const checked = checkInsights(good, facts);
    expect(checked).not.toBeNull();
    expect(checked!.dropped).toBe(1);
    expect(checked!.insights.headline).toBe(`Three properties reach ${facts.combinedReach}.`);
    expect(checked!.insights.strengths).toEqual([`${facts.lowestCpm!.name} is cheapest at ${facts.lowestCpm!.cpm}.`]);
    expect(checked!.insights.watchouts).toEqual(["Reach is estimated."]);
    expect(checked!.insights.suggestions).toHaveLength(4);

    expect(checkInsights({ ...good, headline: "Reach 9.75M people." }, facts)).toBeNull();
    expect(checkInsights({ ...good, summary: "CPM falls to ₹42." }, facts)).toBeNull();
  });

  it("validates the AI answer and the route's reply", () => {
    expect(InsightsSchema.safeParse({ headline: " ", summary: "x", strengths: [], watchouts: [], suggestions: [] }).success).toBe(false);
    expect(InsightsSchema.safeParse({ headline: "x", summary: "x", strengths: Array(7).fill("y"), watchouts: [], suggestions: [] }).success).toBe(false);
    expect(AnalyzeResponseSchema.safeParse({ ok: false, reason: "bad-request" }).success).toBe(true);
    const rules = { ok: true, source: "rules", model: null, insights: ruleInsights(facts), dropped: 0, note: "not-configured" };
    expect(AnalyzeResponseSchema.safeParse(rules).success).toBe(true);
    expect(AnalyzeResponseSchema.safeParse({ ...rules, source: "guess" }).success).toBe(false);
  });
});
