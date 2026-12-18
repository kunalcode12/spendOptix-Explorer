// Plain-language explanations built from the same numbers the table shows: filter summaries,
// "Why it's in the plan" lines, and confidence roll-ups. Deterministic templates, no AI.
import { AGE_LABELS, METROS, STATES } from "./enums";
import type { Confidence, Metro } from "./enums";
import { FILTER_LABELS, isActive, selectedStates, type FilterKey, type Filters, type Match } from "./filters";
import { compact, inr, listJoin, sharePct } from "./format";
import type { Property, Provenance } from "./schema";

const CONF_RANK: Record<Confidence, number> = { High: 3, Medium: 2, Low: 1 };
export const lowestConfidence = (levels: readonly Confidence[]): Confidence =>
  levels.reduce<Confidence>((lo, c) => (CONF_RANK[c] < CONF_RANK[lo] ? c : lo), "High");

/** A reach waterfall step named with the values your filters chose, e.g. "Language: Hindi, English". */
export function stepLabel(key: string, f: Filters, fallback: string): string {
  switch (key) {
    case "language":
      return `Language: ${f.languages.join(", ")}`;
    case "geography": {
      const places = [f.metros.length === METROS.length ? "top 8 metros" : f.metros.join(", "), f.states.join(", ")].filter(Boolean);
      return `Geography: ${places.join("; ")}`;
    }
    case "gender":
      return `Gender: ${f.genders.join(", ")}`;
    case "age":
      return `Age: ${f.ages.map((a) => AGE_LABELS[a]).join(", ")}${fallback.includes("adults") ? " (adults only)" : ""}`;
    case "income":
      return `Household income: ${f.incomes.join(", ")}`;
    default:
      return fallback;
  }
}

export function placePhrase(f: Filters): string {
  const allMetros = f.metros.length === METROS.length;
  const parts: string[] = [];
  if (allMetros) parts.push("the top 8 metros");
  else if (f.metros.length) parts.push(listJoin(f.metros));
  if (f.states.length) parts.push(f.states.length > 4 ? `${f.states.length} states` : listJoin(f.states));
  if (parts.length === 0) return "across India";
  return `in ${listJoin(parts)}`;
}

export function audiencePhrase(f: Filters): string {
  const who =
    f.genders.length === 1 && f.genders[0] === "Female"
      ? "women"
      : f.genders.length === 1 && f.genders[0] === "Male"
        ? "men"
        : f.genders.length === 1
          ? "users of unknown gender"
          : "users";
  const ages = f.ages.length ? ` ${f.ages.map((a) => AGE_LABELS[a]).join(", ")}` : "";
  const income = f.incomes.length ? ` with ${listJoin(f.incomes)} household income` : "";
  return `${who}${ages}${income}`;
}

/** One human-readable line per active filter, e.g. "Language: Hindi, English". */
export function describeFilters(f: Filters): string[] {
  const out: string[] = [];
  const add = (key: FilterKey, value: string) => out.push(`${FILTER_LABELS[key]}: ${value}`);
  if (isActive(f, "platforms")) add("platforms", f.platforms.join(", "));
  if (isActive(f, "mediaTypes")) add("mediaTypes", f.mediaTypes.join(", "));
  if (isActive(f, "environments")) add("environments", f.environments.join(", "));
  if (isActive(f, "geography")) {
    const places = [
      f.metros.length === METROS.length ? "Top 8 metros" : f.metros.join(", "),
      f.states.length === STATES.length ? "all states" : f.states.join(", "),
    ].filter(Boolean);
    if (f.nationalOnly) places.push("national footprint only");
    add("geography", places.join("; "));
  }
  if (isActive(f, "categories")) add("categories", f.categories.join(", "));
  if (isActive(f, "languages")) add("languages", f.languages.join(", "));
  if (isActive(f, "price")) {
    const basis = f.priceBasis === "floor" ? "Floor CPM (₹)" : "Rate-card CPM (₹)";
    const range =
      f.priceMin !== null && f.priceMax !== null
        ? `${inr(f.priceMin)}–${inr(f.priceMax)}`
        : f.priceMax !== null
          ? `≤ ${inr(f.priceMax)}`
          : `≥ ${inr(f.priceMin!)}`;
    out.push(`${basis}: ${range}`);
  }
  if (isActive(f, "affinities")) add("affinities", f.affinities.join(", "));
  if (isActive(f, "genders")) add("genders", f.genders.join(", "));
  if (isActive(f, "ages")) add("ages", f.ages.map((a) => AGE_LABELS[a]).join(", "));
  if (isActive(f, "incomes")) add("incomes", f.incomes.join(", "));
  if (f.showForeign) out.push("Including foreign-focused properties");
  if (f.minTargetPct !== null) out.push(`Minimum target share: ${f.minTargetPct}%`);
  return out;
}

/** Lowest confidence among the inputs that drive a row's reach in the current filters. */
export function reachConfidence(m: Match, f: Filters): Confidence {
  const a = m.property.audience;
  const provs: Provenance[] = [m.reach.lead.mau.prov];
  if (f.languages.length) provs.push(a.languageMix.prov);
  if (isActive(f, "geography") && (f.metros.length || f.states.length)) provs.push(a.geo.prov);
  if (f.genders.length) provs.push(a.gender.prov);
  if (f.ages.length) provs.push(a.age.prov);
  if (f.incomes.length) provs.push(a.income.prov);
  return lowestConfidence(provs.map((p) => p.confidence));
}

function topMetros(m: Match, n: number): Metro[] {
  return METROS.map((metro, i) => ({ metro, v: m.reach.metro[i]! }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, n)
    .map((x) => x.metro);
}

/** "Why it's in the plan": the facts that put this row in the results, in planner order. */
export function whyLine(m: Match, f: Filters, avgTargetShare: number | null): string {
  const p = m.property;
  const parts: string[] = [];

  if (f.languages.length) {
    const hits = p.languages.filter((l) => f.languages.includes(l.language));
    parts.push(hits.map((l) => (l.depth === "partial" ? `${l.language} (partial)` : l.language)).join(" + "));
  } else {
    const top = topLanguages(p, 2);
    if (top.length) parts.push(`mostly ${listJoin(top)}`);
  }

  const envs = [...new Set(m.surfaces.map((s) => s.environment.value))];
  const media = [...new Set(m.surfaces.flatMap((s) => s.mediaTypes.value))].filter((x) => !f.mediaTypes.length || f.mediaTypes.includes(x));
  parts.push(`${listJoin(envs)} ${media.map((x) => x.toLowerCase()).join(" + ")}`.trim());

  if (f.categories.length) {
    const hits = p.categories.filter((c) => f.categories.includes(c.category)).map((c) => c.category);
    if (hits.length) parts.push(listJoin(hits));
  }
  if (f.affinities.length) {
    const hits = p.affinities.filter((a) => f.affinities.includes(a.affinity)).map((a) => a.affinity);
    if (hits.length) parts.push(listJoin(hits));
  }

  if (f.priceMax !== null || f.priceMin !== null) {
    const prices = m.surfaces.map((s) => (f.priceBasis === "floor" ? s.floor.value : s.cpm.effective));
    const word = f.priceBasis === "floor" ? (prices.length > 1 ? "floors" : "floor") : prices.length > 1 ? "CPMs" : "CPM";
    const bound = f.priceMax !== null ? ` under ${inr(f.priceMax)}` : "";
    parts.push(`${word} ${prices.map((x) => inr(x)).join("/")}${bound}`);
  }

  let reachText = `≈${compact(m.reach.reach)} ${audiencePhrase(f)} ${placePhrase(f)} (${sharePct(m.reach.targetShare)} of ${compact(m.reach.mau)})`;
  if (f.metros.length > 1 || f.states.length) {
    const top = topMetros(m, 2);
    if (top.length) reachText += `, mostly ${listJoin(top)}`;
  }
  parts.push(reachText);

  if (avgTargetShare && avgTargetShare > 0) {
    const index = m.reach.targetShare / avgTargetShare;
    if (index >= 1.25) parts.push(`${index.toFixed(1)}× the average fit`);
  }
  const conf = reachConfidence(m, f);
  if (conf === "Low") parts.push("reach estimate Low confidence");
  return `${parts.filter(Boolean).join(" · ")}.`;
}

export function topLanguages(p: Property, n: number): string[] {
  return Object.entries(p.audience.languageMix.shares)
    .filter(([k, v]) => k !== "Other" && k !== "Unknown" && (v ?? 0) > 0)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .slice(0, n)
    .map(([k]) => k);
}

/** "Hindi +7" as in the mockup: the main language and how many more. */
export function languageSummary(p: Property): string {
  if (p.languages.length === 0) return p.otherLanguages.length ? `${p.otherLanguages[0]} (not in list)` : "None listed";
  const main = topLanguages(p, 1)[0] ?? p.languages[0]!.language;
  const more = p.languages.length - 1;
  return more > 0 ? `${main} +${more}` : main;
}

export const statesInFilter = selectedStates;
