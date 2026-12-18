// POST /api/analyze: "Analyze my choices", a short read-out of the shortlist plan.
//
// - The server rebuilds the plan from the property ids and the applied filters (the same query string
//   the page shares), so the model only ever sees numbers this app computed, never client numbers.
// - With no key, when rate-limited, or on any AI failure, the rule-based read-out comes back instead
//   (source "rules", with a note saying why). The page never breaks for want of the AI.
// - The model answers in a strict JSON schema, Zod validates it, and every sentence is checked: one
//   that cites a number not found in the plan's facts is dropped (a bad headline or summary rejects
//   the whole answer).
import { NextResponse, type NextRequest } from "next/server";
import { z } from "@/domain/zod";
import { runFilters } from "@/domain/filters";
import { INSIGHTS_JSON_SCHEMA, INSIGHTS_SYSTEM_PROMPT, InsightsSchema, checkInsights, planFacts, ruleInsights, type AnalyzeResponse } from "@/domain/insights";
import { buildPlan } from "@/domain/plan";
import { decodeState } from "@/domain/url";
import { properties, propertyById } from "@/lib/data";
import { NO_STORE, callLlm, clientIp, crossOrigin, fail, rateLimiter, readJson } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({
  ids: z.array(z.string().regex(/^[a-z0-9-]{1,60}$/)).min(1).max(50),
  state: z.string().max(2000),
  budget: z.number().int().min(0).max(1e12).nullable(),
  allocation: z.enum(["equal", "reach"]),
});

const NAMES: ReadonlyMap<string, string> = new Map(properties.map((p) => [p.id, p.name]));
const limited = rateLimiter({ perIp: 6, overall: 20 });
const reply = (body: AnalyzeResponse) => NextResponse.json(body, { headers: NO_STORE });

export async function POST(req: NextRequest) {
  if (crossOrigin(req)) return fail("forbidden", 403);
  const read = await readJson(req, 8000);
  if (!read.ok) return read.response;
  const parsed = RequestSchema.safeParse(read.body);
  if (!parsed.success) return fail("bad-request", 400);

  const { ids, state, budget, allocation } = parsed.data;
  const filters = decodeState(state).filters;
  const known = [...new Set(ids)].filter((id) => propertyById.has(id));
  const plan = buildPlan(known, runFilters(properties, filters), NAMES, filters, budget, allocation);
  const facts = planFacts(plan, (id) => propertyById.get(id));
  const rules = (note: string): AnalyzeResponse => ({ ok: true, source: "rules", model: null, insights: ruleInsights(facts), dropped: 0, note });

  const key = process.env.GROQ_API_KEY;
  if (!key) return reply(rules("not-configured"));
  if (plan.rows.length === 0) return reply(rules("empty"));
  if (limited(clientIp(req))) return reply(rules("rate-limited"));

  const ai = await callLlm(key, {
    tag: "analyze",
    system: INSIGHTS_SYSTEM_PROMPT,
    user: `<facts>\n${JSON.stringify(facts)}\n</facts>`,
    schemaName: "plan_readout",
    schema: INSIGHTS_JSON_SCHEMA,
    maxTokens: 1600,
    timeoutMs: 12000,
    temperature: 0.2,
  });
  if (!ai.ok) return reply(rules(ai.reason));
  const answer = InsightsSchema.safeParse(ai.json);
  if (!answer.success) return reply(rules("invalid-answer"));
  const checked = checkInsights(answer.data, facts);
  if (!checked) return reply(rules("number-check"));
  return reply({ ok: true, source: "ai", model: ai.model, insights: checked.insights, dropped: checked.dropped });
}
