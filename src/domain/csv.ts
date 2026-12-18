// CSV export: RFC 4180 (CRLF, quoted fields), UTF-8 with a byte-order mark so Excel reads ₹
// correctly, and guarded against formula injection (cells starting with = + - @ tab or CR).
import { AGE_BANDS, GENDERS, INCOME_BANDS } from "./enums";
import type { Filters, Match } from "./filters";
import { describeFilters, reachConfidence } from "./explain";

const DANGEROUS = /^[=+\-@\t\r]/;

/** Quote a text cell per RFC 4180 and neutralise spreadsheet formulas. */
export function csvText(value: string): string {
  let v = value;
  if (DANGEROUS.test(v)) v = `'${v}`;
  if (/[",\r\n]/.test(v)) v = `"${v.replace(/"/g, '""')}"`;
  return v;
}

const num = (n: number, digits = 0): string => (Number.isFinite(n) ? n.toFixed(digits) : "");

export const CSV_HEADERS = [
  "Property",
  "Listed in CSV as",
  "India relevance",
  "Environment (matching screens)",
  "Platforms",
  "Media types",
  "Languages",
  "Categories",
  "Geography footprint",
  "India MAU (largest matching screen)",
  "Reach in filters",
  "Target % (reach ÷ MAU)",
  "Reach confidence",
  "CPM used (₹)",
  "Rate-card CPM in CSV (₹)",
  "Floor CPM (₹)",
  ...GENDERS.map((g) => `${g} %`),
  ...AGE_BANDS.map((a) => `Age ${a} %`),
  ...INCOME_BANDS.map((i) => `${i} income % (in filtered places)`),
  "Gender split confidence",
  "Age split confidence",
  "Income split confidence",
  "Language confidence",
  "Flags",
  "Filters applied",
  "Data version",
];

export function toCsv(matches: readonly Match[], f: Filters, dataVersion: string): string {
  const filters = describeFilters(f).join("; ") || "None (all properties)";
  const lines = [CSV_HEADERS.map(csvText).join(",")];
  for (const m of matches) {
    const p = m.property;
    const lead = m.reach.lead;
    const a = p.audience;
    const langConf = p.languages.length ? p.languages.map((l) => `${l.language} ${l.prov.confidence}`).join("; ") : "";
    const cells: string[] = [
      csvText(p.name),
      csvText(p.surfaces.map((s) => s.csvName).join(" | ")),
      csvText(p.relevance.value),
      csvText([...new Set(m.surfaces.map((s) => s.environment.value))].join(", ")),
      csvText([...new Set(m.surfaces.flatMap((s) => s.platforms.value))].join(", ")),
      csvText([...new Set(m.surfaces.flatMap((s) => s.mediaTypes.value))].join(", ")),
      csvText(p.languages.map((l) => (l.depth === "partial" ? `${l.language} (partial)` : l.language)).join(", ")),
      csvText(p.categories.map((c) => c.category).join(", ")),
      csvText(p.footprint.value.national ? "National" : p.footprint.value.states.join(", ")),
      num(m.reach.mau),
      num(m.reach.reach),
      num(m.reach.targetShare * 100, 2),
      csvText(reachConfidence(m, f)),
      num(lead.cpm.effective),
      num(lead.cpm.original),
      num(lead.floor.value),
      ...a.gender.pct.map((x) => num(x)),
      ...a.age.pct.map((x) => num(x)),
      ...m.reach.incomeMix.map((x) => num(x * 100, 1)),
      csvText(a.gender.prov.confidence),
      csvText(a.age.prov.confidence),
      csvText(a.income.prov.confidence),
      csvText(langConf),
      csvText(p.flags.map((fl) => fl.label).join("; ")),
      csvText(filters),
      csvText(dataVersion),
    ];
    lines.push(cells.join(","));
  }
  return `﻿${lines.join("\r\n")}\r\n`;
}
