// Shared guards for the AI routes: same-origin check, JSON body limits, per-instance rate limits,
// and the call to an OpenAI-compatible chat API (Groq by default) with a strict JSON schema.
// The key is read from server env by the caller and never leaves the server.
import { NextResponse, type NextRequest } from "next/server";

export const NO_STORE = { "Cache-Control": "no-store" } as const;

export const fail = (reason: string, status = 200) => NextResponse.json({ ok: false, reason }, { status, headers: NO_STORE });

/** A request from another site is refused. Requests with no Origin header (same-origin tools) pass. */
export function crossOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== req.headers.get("host");
  } catch {
    return true;
  }
}

export type JsonBody = { ok: true; body: unknown } | { ok: false; response: NextResponse };

/** JSON only, at most `maxChars` characters, parsed or refused with the matching status. */
export async function readJson(req: NextRequest, maxChars: number): Promise<JsonBody> {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return { ok: false, response: fail("bad-request", 415) };
  const raw = await req.text();
  if (raw.length > maxChars) return { ok: false, response: fail("too-long", 413) };
  try {
    return { ok: true, body: JSON.parse(raw) };
  } catch {
    return { ok: false, response: fail("bad-request", 400) };
  }
}

/**
 * Sliding-window limits per IP and overall. Per server instance: what a free serverless deployment
 * offers without a shared store.
 */
export function rateLimiter({ perIp, overall, windowMs = 60_000 }: { perIp: number; overall: number; windowMs?: number }) {
  const hits = new Map<string, number[]>();
  return (ip: string, now = Date.now()): boolean => {
    const recent = (key: string) => (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    const mine = recent(ip);
    const all = recent("*");
    if (mine.length >= perIp || all.length >= overall) return true;
    if (hits.size > 5000) hits.clear();
    hits.set(ip, [...mine, now]);
    hits.set("*", [...all, now]);
    return false;
  };
}

export const clientIp = (req: NextRequest): string => (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "unknown";

export interface LlmRequest {
  /** Short name for server logs; no user content is ever logged. */
  tag: string;
  system: string;
  user: string;
  schemaName: string;
  schema: object;
  maxTokens: number;
  timeoutMs: number;
  temperature?: number;
}

export type LlmResult = { ok: true; json: unknown; model: string } | { ok: false; reason: "rate-limited" | "unavailable" | "invalid-answer" };

/** One chat completion with structured output. Any failure is a reason, never a thrown error. */
export async function callLlm(key: string, r: LlmRequest): Promise<LlmResult> {
  const baseUrl = (process.env.LLM_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
  const model = process.env.LLM_MODEL || "openai/gpt-oss-20b";
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: r.temperature ?? 0,
        max_completion_tokens: r.maxTokens,
        reasoning_effort: "low",
        messages: [
          { role: "system", content: r.system },
          { role: "user", content: r.user },
        ],
        response_format: { type: "json_schema", json_schema: { name: r.schemaName, strict: true, schema: r.schema } },
      }),
      signal: AbortSignal.timeout(r.timeoutMs),
      cache: "no-store",
    });
    if (!res.ok) {
      console.warn(`${r.tag}: upstream status ${res.status}`);
      return { ok: false, reason: res.status === 429 ? "rate-limited" : "unavailable" };
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return { ok: false, reason: "unavailable" };
    try {
      return { ok: true, json: JSON.parse(content), model };
    } catch {
      return { ok: false, reason: "invalid-answer" };
    }
  } catch (e) {
    console.warn(`${r.tag}: ${e instanceof Error ? e.name : "error"}`);
    return { ok: false, reason: "unavailable" };
  }
}
