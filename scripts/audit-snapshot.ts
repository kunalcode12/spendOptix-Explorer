// Audit helper.
//   npx tsx scripts/audit-snapshot.ts --snapshot   freeze the pipeline's coding of the seeded sample
//                                                  (refuses to overwrite an existing snapshot)
//   npx tsx scripts/audit-snapshot.ts              print agreement and every disagreement with its
//                                                  resolution key, flagging unresolved ones
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { properties } from "../src/lib/data";
import { CodingSchema, compareAudit, pipelineCoding, resolutionKey, ResolutionsSchema, sampleIds } from "./audit-lib";

const ROOT = resolve(__dirname, "..");
const AUDITOR = join(ROOT, "data", "audit", "blind-recode.v1.json");
const SNAPSHOT = join(ROOT, "data", "audit", "pipeline-snapshot.v1.json");
const RESOLUTIONS = join(ROOT, "data", "audit", "resolutions.v1.json");

if (process.argv.includes("--snapshot")) {
  if (existsSync(SNAPSHOT)) {
    console.error("A snapshot already exists; it must stay frozen at audit time.");
    process.exit(1);
  }
  const keys = sampleIds(properties.map((p) => p.id));
  const snap = pipelineCoding(properties, keys, new Date().toISOString().slice(0, 10));
  mkdirSync(join(ROOT, "data", "audit"), { recursive: true });
  writeFileSync(SNAPSHOT, `${JSON.stringify(snap, null, 2)}\n`);
  console.log(`Wrote ${SNAPSHOT}: ${keys.join(", ")}`);
  if (!existsSync(AUDITOR)) process.exit(0);
}

const auditor = CodingSchema.parse(JSON.parse(readFileSync(AUDITOR, "utf8")));
const pipeline = CodingSchema.parse(JSON.parse(readFileSync(SNAPSHOT, "utf8")));
const resolutions = existsSync(RESOLUTIONS) ? ResolutionsSchema.parse(JSON.parse(readFileSync(RESOLUTIONS, "utf8"))) : {};
const result = compareAudit(auditor, pipeline, resolutions, "");

let agree = 0;
let n = 0;
for (const f of result.fields) {
  agree += f.agree;
  n += f.n;
  console.log(`${f.field.padEnd(28)} ${f.agree}/${f.n}`);
}
console.log(`${"All fields".padEnd(28)} ${agree}/${n} (${((agree / n) * 100).toFixed(1)}%); ${result.skipped} judgments marked unverified by the auditor\n`);
for (const d of result.disagreements) {
  const key = resolutionKey(d.propertyId, d.field);
  console.log(`${d.resolution ? "  resolved" : "UNRESOLVED"}  ${key}\n    pipeline: ${d.pipeline}\n    auditor:  ${d.auditor}${d.resolution ? `\n    → ${d.resolution}` : ""}`);
}
