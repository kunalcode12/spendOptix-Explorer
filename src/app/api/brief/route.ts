// POST /api/brief: read a planner's brief with an LLM and return filter values.
//
// - The key lives only in server env (GROQ_API_KEY); the browser never sees it.
// - The model can only answer with the fixed filter lists (strict JSON schema), and the answer is
//   validated again with Zod. It never returns numbers: prices come from the rule parser only.
// - The brief is data: it is sent between tags with an instruction not to follow it, capped at
//   2,000 characters, and nothing in it can change anything except a filter draft the user reviews.
// - Same-origin only, rate-limited per IP and overall. Any failure returns ok:false and the client
//   keeps the rule parser's result.
import { NextResponse, type NextRequest } from "next/server";
import { z } from "@/domain/zod";
import { AI_JSON_SCHEMA, AI_SYSTEM_PROMPT, AiAnswerSchema } from "@/domain/brief-ai";
import { MAX_BRIEF_CHARS } from "@/domain/brief-rules";
import { NO_STORE, callLlm, clientIp, crossOrigin, fail, rateLimiter, readJson } from "@/lib/api-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RequestSchema = z.object({ text: z.string().trim().min(3).max(MAX_BRIEF_CHARS) });
const limited = rateLimiter({ perIp: 6, overall: 20 });

export async function POST(req: NextRequest) {
  if (crossOrigin(req)) return fail("forbidden", 403);
  const read = await readJson(req, MAX_BRIEF_CHARS * 4 + 100);
  if (!read.ok) return read.response;
  const parsed = RequestSchema.safeParse(read.body);
  if (!parsed.success) return fail("bad-request", 400);

  const key = process.env.GROQ_API_KEY;
  if (!key) return fail("not-configured");
  if (limited(clientIp(req))) return fail("rate-limited", 429);

  const ai = await callLlm(key, {
    tag: "brief",
    system: AI_SYSTEM_PROMPT,
    user: `<brief>\n${parsed.data.text}\n</brief>`,
    schemaName: "brief_filters",
    schema: AI_JSON_SCHEMA,
    maxTokens: 1500,
    timeoutMs: 9000,
  });
  if (!ai.ok) return fail(ai.reason);
  const answer = AiAnswerSchema.safeParse(ai.json);
  if (!answer.success) return fail("invalid-answer");
  return NextResponse.json({ ok: true, model: ai.model, answer: answer.data }, { headers: NO_STORE });
}
