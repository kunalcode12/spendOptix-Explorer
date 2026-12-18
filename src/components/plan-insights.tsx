"use client";
// "Analyze my choices": a read-out of the shortlist plan. The server writes it with the AI when a key
// is set, checked against the plan's own numbers; otherwise the same facts go through templates.
// A staged loader shows the work, the answer types itself out, and the source is always labelled.
import clsx from "clsx";
import { Check, Lightbulb, LoaderCircle, RefreshCw, Sparkles, ThumbsUp, TriangleAlert, WandSparkles, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
import { AnalyzeResponseSchema, ruleInsights, planFacts, type ConfidenceLabel, type Insights, type PlanFacts } from "@/domain/insights";
import type { Allocation, Plan } from "@/domain/plan";
import { propertyById } from "@/lib/data";
import { Gauge } from "./charts";

const STEPS = ["Reading your shortlist and filters", "Checking reach, overlap and confidence", "Writing the read-out"] as const;
/** Long enough to follow the steps; the answer is ready well before on a fast connection. */
const MIN_WORK_MS = 2600;

const NOTE: Record<string, string> = {
  "not-configured": "The AI step is not configured on this server, so this read-out comes from templates over the same numbers.",
  "rate-limited": "The AI is busy right now (rate limit), so this read-out comes from templates over the same numbers.",
  unavailable: "The AI service did not answer in time, so this read-out comes from templates over the same numbers.",
  "invalid-answer": "The AI answer failed validation, so this read-out comes from templates over the same numbers.",
  "number-check": "The AI answer cited numbers that are not in your plan, so it was discarded; this read-out comes from templates.",
  empty: "Nothing in the plan matches the applied filters.",
  failed: "The analysis service failed, so this read-out comes from templates over the same numbers.",
  offline: "The analysis service could not be reached (offline?), so this read-out comes from templates over the same numbers.",
};

const DIAL: Record<ConfidenceLabel, string> = { Solid: "var(--conf-high-mark)", Fair: "var(--conf-medium-mark)", Shaky: "var(--conf-low-mark)" };

interface Result {
  insights: Insights;
  source: "ai" | "rules";
  model: string | null;
  dropped: number;
  note?: string;
  key: string;
}

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

const subscribeMotion = (cb: () => void) => {
  const m = window.matchMedia("(prefers-reduced-motion: reduce)");
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
};
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

/** Reveals `text` a few characters at a time after `delayMs`; all at once with reduced motion. */
function useTyped(text: string, cps: number, delayMs: number, reduce: boolean): { shown: string; done: boolean } {
  const [state, setState] = useState({ text: "", n: 0 });
  useEffect(() => {
    if (reduce) return;
    const start = performance.now() + delayMs;
    const id = window.setInterval(() => {
      const t = performance.now() - start;
      if (t < 0) return;
      const n = Math.min(text.length, Math.ceil((t / 1000) * cps));
      setState({ text, n });
      if (n >= text.length) window.clearInterval(id);
    }, 24);
    return () => window.clearInterval(id);
  }, [text, cps, delayMs, reduce]);
  if (reduce) return { shown: text, done: true };
  const n = state.text === text ? state.n : 0;
  return { shown: text.slice(0, n), done: n >= text.length };
}

function Working({ stage }: { stage: number }) {
  return (
    <div className="mt-5 flex flex-col items-start gap-5 sm:flex-row sm:items-center" role="status" aria-live="polite">
      <span className="relative inline-flex size-16 shrink-0 items-center justify-center" aria-hidden="true">
        <span className="pulse-ring absolute inset-0 rounded-full" />
        <span className="orbit absolute inset-0 rounded-full border-2 border-dashed border-[color-mix(in_oklab,var(--accent)_55%,transparent)]" />
        <span className="inline-flex size-11 items-center justify-center rounded-full bg-ink text-on-ink shadow-[var(--shadow-pill)]">
          <Sparkles className="size-5" />
        </span>
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[22px] font-semibold tracking-tight">
          <span className="shimmer-text">Generating</span>
          <span className="typing-dots inline-flex gap-1 text-accent" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="sr-only">your plan read-out</span>
        </p>
        <ol className="mt-3 grid gap-1.5 text-[14.5px]">
          {STEPS.map((s, i) => (
            <li key={s} className={clsx("flex items-center gap-2.5 transition-colors", i <= stage ? "text-on-surface" : "text-on-surface-variant opacity-60")}>
              <span
                className={clsx(
                  "inline-flex size-5 shrink-0 items-center justify-center rounded-full",
                  i < stage ? "bg-ink text-on-ink" : i === stage ? "bg-accent-soft text-accent-ink" : "bg-surface-container",
                )}
                aria-hidden="true"
              >
                {i < stage ? <Check className="size-3" strokeWidth={3} /> : i === stage ? <LoaderCircle className="orbit size-3" /> : null}
              </span>
              {s}
              <span className="sr-only">{i < stage ? " (done)" : i === stage ? " (in progress)" : ""}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function ConfidenceDial({ facts, size = 176 }: { facts: PlanFacts; size?: number }) {
  const c = facts.confidence;
  return (
    <div className="flex flex-col items-center text-center">
      <Gauge value={c.score / 100} label={`Data confidence ${c.score} out of 100: ${c.label}`} size={size} color={DIAL[c.label]}>
        <span className="display-num text-[40px]">{c.score}</span>
        <span className="text-[13px] font-semibold">{c.label}</span>
      </Gauge>
      <p className="mt-2 text-[13px] font-semibold">Data confidence</p>
      <p className="mt-0.5 max-w-[15rem] text-[12px] leading-snug text-on-surface-variant">Reach-weighted: High inputs count 1, Medium 0.65, Low 0.35.</p>
    </div>
  );
}

const LISTS: { key: "strengths" | "watchouts" | "suggestions"; title: string; icon: LucideIcon; tone: string; empty: string }[] = [
  { key: "strengths", title: "What works", icon: ThumbsUp, tone: "bg-[var(--known-bg)] text-[var(--known)]", empty: "Nothing stands out yet." },
  { key: "watchouts", title: "Watch out for", icon: TriangleAlert, tone: "bg-tertiary-container text-on-tertiary-container", empty: "No red flags in these numbers." },
  { key: "suggestions", title: "Try next", icon: Lightbulb, tone: "bg-accent-soft text-accent-ink", empty: "No changes suggested." },
];

function Readout({ result, facts, stale, reduce }: { result: Result; facts: PlanFacts; stale: boolean; reduce: boolean }) {
  const { insights: x } = result;
  const headCps = 70;
  const head = useTyped(x.headline, headCps, 0, reduce);
  const sumDelay = Math.round((x.headline.length / headCps) * 1000) + 250;
  const sum = useTyped(x.summary, 150, sumDelay, reduce);
  return (
    <div className="mt-5">
      <p className="flex flex-wrap items-center gap-2 text-[13px]">
        {result.source === "ai" ? (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-0.5 font-semibold text-on-ink">
              <Sparkles className="size-3.5" aria-hidden="true" />
              AI
            </span>
            <span className="text-on-surface-variant">
              {result.model} · every number checked against your plan
              {result.dropped > 0 && ` · ${result.dropped} line${result.dropped === 1 ? "" : "s"} with an unknown number dropped`}
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-2.5 py-0.5 font-semibold">Rules</span>
            <span className="text-on-surface-variant">{NOTE[result.note ?? ""] ?? "Written from templates over your plan's numbers."}</span>
          </>
        )}
      </p>

      <div className="mt-4 grid items-center gap-6 lg:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <p className="sr-only">
            {x.headline} {x.summary}
          </p>
          <div aria-hidden="true">
            <p className={clsx("display-title text-[clamp(1.35rem,2.1vw,1.75rem)]", !head.done && "caret")}>{head.shown || " "}</p>
            <p className={clsx("mt-3 min-h-[3lh] text-[15.5px] leading-relaxed text-on-surface-variant", head.done && !sum.done && "caret")}>{sum.shown}</p>
          </div>
        </div>
        <ConfidenceDial facts={facts} />
      </div>

      {sum.done && (
        <div className="mt-6 grid gap-3 lg:grid-cols-3">
          {LISTS.map((l, i) => {
            const items = x[l.key];
            return (
              <div key={l.key} className="rise rounded-[22px] bg-surface-lowest p-4 shadow-[0_0_0_1px_var(--hairline)]" style={{ "--i": i * 2 } as CSSProperties}>
                <p className="mb-3 flex items-center gap-2.5 font-semibold">
                  <span className={clsx("inline-flex size-8 items-center justify-center rounded-xl", l.tone)} aria-hidden="true">
                    <l.icon className="size-4" />
                  </span>
                  {l.title}
                </p>
                {items.length ? (
                  <ul className="space-y-2.5 text-[14.5px] leading-snug">
                    {items.map((t) => (
                      <li key={t} className="flex gap-2">
                        <span className="mt-[0.55em] inline-block size-1.5 shrink-0 rounded-full bg-on-surface-variant" aria-hidden="true" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[14px] text-on-surface-variant">{l.empty}</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {stale && (
        <p className="mt-4 flex items-center gap-2 rounded-2xl bg-tertiary-container px-3.5 py-2.5 text-[14px] text-on-tertiary-container" role="status">
          <RefreshCw className="size-4 shrink-0" aria-hidden="true" />
          The plan changed since this read-out. Analyze again to refresh it.
        </p>
      )}
    </div>
  );
}

export function PlanInsights({ plan, ids, state, budget, allocation }: { plan: Plan; ids: readonly string[]; state: string; budget: number | null; allocation: Allocation }) {
  const facts = useMemo(() => planFacts(plan, (id) => propertyById.get(id)), [plan]);
  const reduce = useReducedMotion();
  const runKey = JSON.stringify([ids, state, budget, allocation]);
  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const stale = result !== null && result.key !== runKey;

  const analyze = async () => {
    const key = runKey;
    setBusy(true);
    setStage(0);
    const timers = [window.setTimeout(() => setStage(1), 850), window.setTimeout(() => setStage(2), 1750)];
    const started = performance.now();
    let out: Omit<Result, "key">;
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids, state, budget, allocation }),
      });
      // A reply that is not JSON (an error page, say) is a failed service, not a lost connection.
      const data = AnalyzeResponseSchema.safeParse(await res.json().catch(() => null));
      out =
        data.success && data.data.ok
          ? { insights: data.data.insights, source: data.data.source, model: data.data.model, dropped: data.data.dropped, note: data.data.note }
          : { insights: ruleInsights(facts), source: "rules", model: null, dropped: 0, note: "failed" };
    } catch {
      out = { insights: ruleInsights(facts), source: "rules", model: null, dropped: 0, note: "offline" };
    }
    const wait = MIN_WORK_MS - (performance.now() - started);
    if (wait > 0) await sleep(wait);
    timers.forEach((t) => window.clearTimeout(t));
    setResult({ ...out, key });
    setBusy(false);
  };

  return (
    <section aria-labelledby="plan-ai-title" className="grain rounded-[28px] p-1.5 shadow-[var(--shadow-card)]" data-testid="plan-insights">
      <div className="grain-panel rounded-[23px] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-ink text-on-ink shadow-[var(--shadow-pill)]" aria-hidden="true">
              <Sparkles className="size-5" />
            </span>
            <div className="min-w-0">
              <h3 id="plan-ai-title" className="text-[19px] font-semibold tracking-tight">
                Plan read-out
              </h3>
              <p className="text-[14px] text-on-surface-variant">What works, what to watch and what to try next, from your plan&apos;s own numbers.</p>
            </div>
          </div>
          <button type="button" onClick={analyze} disabled={busy || plan.rows.length === 0} className="btn btn-ink min-h-12 px-5">
            {busy ? <LoaderCircle className="orbit size-4" aria-hidden="true" /> : <WandSparkles className="size-4" aria-hidden="true" />}
            {busy ? "Analyzing…" : result ? "Analyze again" : "Analyze my choices"}
          </button>
        </div>

        {busy ? (
          <Working stage={stage} />
        ) : result ? (
          <Readout key={result.key + result.insights.headline} result={result} facts={facts} stale={stale} reduce={reduce} />
        ) : (
          <div className="mt-5 grid items-center gap-6 lg:grid-cols-[1fr_auto]">
            <div>
              <p className="text-[15.5px] leading-relaxed">
                {plan.rows.length === 0
                  ? "Nothing in the plan matches the applied filters yet."
                  : `${facts.properties} ${facts.properties === 1 ? "property" : "properties"} · ${facts.combinedReach} combined reach (may overlap)${facts.budget ? ` · ${facts.budget} budget` : ""}.`}
              </p>
              <p className="mt-1.5 text-[14px] text-on-surface-variant">
                The read-out uses only numbers this app computed for your plan. With an AI key on the server it is written by the model and every number is checked;
                without one it comes from templates.
              </p>
              <ul className="mt-4 flex flex-wrap gap-2" aria-label="What the read-out covers">
                {LISTS.map((l) => (
                  <li key={l.key} className="inline-flex items-center gap-2 rounded-full bg-surface-lowest py-1 pl-1 pr-3 text-[13.5px] font-medium shadow-[0_0_0_1px_var(--hairline)]">
                    <span className={clsx("inline-flex size-6 items-center justify-center rounded-full", l.tone)} aria-hidden="true">
                      <l.icon className="size-3.5" />
                    </span>
                    {l.title}
                  </li>
                ))}
              </ul>
            </div>
            <ConfidenceDial facts={facts} size={160} />
          </div>
        )}
      </div>
    </section>
  );
}
