"use client";
// "Paste a brief, get filters". The rule parser reads the brief instantly; if the server has an AI
// key, the model fills only what the rules left empty. A short staged loader shows each step, every
// value is an editable chip with the words it came from, vague words are flagged, and nothing
// applies until the user chooses.
import clsx from "clsx";
import { AlertTriangle, ArrowRight, Check, CornerDownLeft, Sparkles, Wand2, X, Zap } from "lucide-react";
import { Dialog } from "radix-ui";
import { useId, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from "react";
import { BriefResponseSchema, mergeAi, type AiAnswer } from "@/domain/brief-ai";
import { MAX_BRIEF_CHARS, parseBrief, type BriefChip } from "@/domain/brief-rules";
import { AGE_LABELS, METROS } from "@/domain/enums";
import { FILTER_KEYS, FILTER_LABELS, activeCount, clearKey, emptyFilters, isActive, type Filters, type ListKey } from "@/domain/filters";
import { groupIndian } from "@/domain/format";

export const TEST_BRIEF_TEXT = "Reach women 25–34 in metros, Hindi and English, on premium video, under ₹250 CPM.";

interface Chip {
  id: string;
  label: string;
  ai: boolean;
  remove: (f: Filters) => Filters;
}

function priceText(f: Filters): string {
  if (f.priceMin !== null && f.priceMax !== null) return `₹${f.priceMin}–₹${f.priceMax}`;
  if (f.priceMax !== null) return `≤ ₹${f.priceMax}`;
  return `≥ ₹${f.priceMin}`;
}

export function filterChips(f: Filters, aiValues: ReadonlySet<string>): Chip[] {
  const out: Chip[] = [];
  for (const key of FILTER_KEYS) {
    if (key === "geography") {
      if (f.metros.length === METROS.length) {
        out.push({ id: "metros:all", label: "Geography: Top 8 metros", ai: f.metros.every((m) => aiValues.has(`metros:${m}`)), remove: (x) => ({ ...x, metros: [] }) });
      } else {
        for (const m of f.metros) out.push({ id: `metros:${m}`, label: `Geography: ${m}`, ai: aiValues.has(`metros:${m}`), remove: (x) => ({ ...x, metros: x.metros.filter((y) => y !== m) }) });
      }
      for (const s of f.states) out.push({ id: `states:${s}`, label: `Geography: ${s}`, ai: aiValues.has(`states:${s}`), remove: (x) => ({ ...x, states: x.states.filter((y) => y !== s) }) });
      if (f.nationalOnly) out.push({ id: "nationalOnly", label: "Geography: National footprint only", ai: aiValues.has("nationalOnly:true"), remove: (x) => ({ ...x, nationalOnly: false }) });
      continue;
    }
    if (key === "price") {
      if (isActive(f, "price")) out.push({ id: "price", label: `${f.priceBasis === "floor" ? "Floor CPM" : "Rate-card CPM"}: ${priceText(f)}`, ai: false, remove: (x) => clearKey(x, "price") });
      continue;
    }
    const k = key as ListKey;
    for (const v of f[k] as readonly string[]) {
      out.push({
        id: `${k}:${v}`,
        label: `${FILTER_LABELS[k]}: ${k === "ages" ? AGE_LABELS[v as keyof typeof AGE_LABELS] : v}`,
        ai: aiValues.has(`${k}:${v}`),
        remove: (x) => ({ ...x, [k]: (x[k] as readonly string[]).filter((y) => y !== v) }),
      });
    }
  }
  return out;
}

type AiState = { kind: "idle" } | { kind: "loading" } | { kind: "done"; model: string; added: number } | { kind: "off" } | { kind: "failed"; reason: string };

interface Result {
  filters: Filters;
  readings: BriefChip[];
  notes: string[];
  aiValues: string[];
  aiReadings: { phrase: string; reading: string }[];
}

const AI_REASON: Record<string, string> = {
  "rate-limited": "the AI is busy (rate limit)",
  unavailable: "the AI service did not answer in time",
  "invalid-answer": "the AI answer failed validation",
  forbidden: "the request was refused",
  "bad-request": "the brief could not be sent",
  "too-long": "the brief is too long",
};

type AiOutcome = { state: AiState; answer?: AiAnswer; model?: string };

async function askAi(text: string): Promise<AiOutcome> {
  try {
    const res = await fetch("/api/brief", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
    const data = BriefResponseSchema.safeParse(await res.json());
    if (!data.success) return { state: { kind: "failed", reason: "the AI answer failed validation" } };
    if (!data.data.ok) return { state: data.data.reason === "not-configured" ? { kind: "off" } : { kind: "failed", reason: AI_REASON[data.data.reason] ?? "the AI step failed" } };
    return { state: { kind: "done", model: data.data.model, added: 0 }, answer: data.data.answer, model: data.data.model };
  } catch {
    return { state: { kind: "failed", reason: "the AI service could not be reached (offline?)" } };
  }
}

const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
/** Long enough to read the steps, short enough not to be in the way. */
const MIN_WORK_MS = 1400;
const STEPS = ["Reading your brief", "Matching words to the filter lists", "Checking with the AI for anything missed"] as const;

export interface BriefDialogHandle {
  run: (text: string) => void;
}

export function BriefDialog({
  ref,
  open,
  onOpenChange,
  onApply,
  onDraft,
  preview,
}: {
  ref?: Ref<BriefDialogHandle>;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onApply: (f: Filters) => void;
  onDraft: (f: Filters) => void;
  /** How many properties a set of filters would return, shown beside Apply. */
  preview: (f: Filters) => number;
}) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [ai, setAi] = useState<AiState>({ kind: "idle" });
  const [working, setWorking] = useState(false);
  const [step, setStep] = useState(0);
  const request = useRef(0);
  const textId = useId();
  const helpId = useId();

  const interpret = async (input: string) => {
    const trimmed = input.trim().slice(0, MAX_BRIEF_CHARS);
    if (!trimmed) return;
    const id = ++request.current;
    const stale = () => id !== request.current;
    setWorking(true);
    setStep(0);
    setResult(null);
    setAi({ kind: "loading" });
    const started = Date.now();
    const parsed = parseBrief(trimmed);
    const rules: Result = { filters: parsed.filters, readings: parsed.chips, notes: parsed.notes, aiValues: [], aiReadings: [] };
    window.setTimeout(() => !stale() && setStep((s) => Math.max(s, 1)), 420);
    window.setTimeout(() => !stale() && setStep((s) => Math.max(s, 2)), 860);

    const box: { outcome: AiOutcome | null } = { outcome: null };
    const pending = askAi(trimmed).then((o) => (box.outcome = o));
    await sleep(Math.max(0, MIN_WORK_MS - (Date.now() - started)));
    if (stale()) return;

    const withAi = (base: Result, o: AiOutcome): { result: Result; state: AiState } => {
      if (!o.answer) return { result: base, state: o.state };
      const merged = mergeAi(base.filters, o.answer);
      return {
        result: { ...base, filters: merged.filters, aiValues: merged.aiValues, aiReadings: o.answer.readings },
        state: { kind: "done", model: o.model ?? "AI", added: merged.aiValues.length },
      };
    };

    if (box.outcome) {
      const done = withAi(rules, box.outcome);
      setResult(done.result);
      setAi(done.state);
      setWorking(false);
      return;
    }
    setResult(rules);
    setWorking(false);
    const outcome = await pending;
    if (stale()) return;
    // Merge into whatever the user has kept since, so removed chips stay removed.
    if (outcome.answer) {
      setResult((prev) => (prev ? withAi(prev, outcome).result : prev));
      setAi({ kind: "done", model: outcome.model ?? "AI", added: mergeAi(rules.filters, outcome.answer).aiValues.length });
    } else {
      setAi(outcome.state);
    }
  };

  const run = (input: string) => {
    setText(input.slice(0, MAX_BRIEF_CHARS));
    void interpret(input);
  };
  useImperativeHandle(ref, () => ({ run }));

  const chips = result ? filterChips(result.filters, new Set(result.aiValues)) : [];
  const n = result ? activeCount(result.filters) : 0;
  const matches = result && n > 0 ? preview({ ...emptyFilters(), ...result.filters }) : null;
  const close = () => onOpenChange(false);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay fixed inset-0 z-40 bg-[var(--scrim)] backdrop-blur-[6px]" />
        <Dialog.Content
          className="dialog-pop fixed left-1/2 top-[4vh] z-50 flex max-h-[92vh] w-[min(96vw,880px)] -translate-x-1/2 flex-col overflow-hidden rounded-[32px] bg-surface text-on-surface shadow-[var(--shadow-lg)] outline-none"
          data-testid="brief-dialog"
        >
          <header className="flex items-start gap-4 px-6 pb-4 pt-6 sm:px-8">
            <span className="grain inline-flex size-12 shrink-0 items-center justify-center rounded-2xl" aria-hidden="true">
              <Sparkles className="size-5 text-on-surface" />
            </span>
            <div className="min-w-0 flex-1">
              <Dialog.Title className="display-title text-[1.75rem]">Paste a brief</Dialog.Title>
              <Dialog.Description id={helpId} className="mt-1 text-on-surface-variant">
                Plain words in, filters out. Rules read the brief instantly; an AI model fills anything the rules missed. You review every value before it applies.
              </Dialog.Description>
            </div>
            <Dialog.Close className="icon-btn" aria-label="Close">
              <X className="size-5" aria-hidden="true" />
            </Dialog.Close>
          </header>

          <div className="thin-scroll relative flex-1 space-y-5 overflow-y-auto px-6 pb-6 sm:px-8">
            <div className="ai-ring glass rounded-[24px] p-1.5">
              <label htmlFor={textId} className="sr-only">
                Brief
              </label>
              <textarea
                id={textId}
                value={text}
                maxLength={MAX_BRIEF_CHARS}
                rows={4}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") void interpret(text);
                }}
                placeholder={TEST_BRIEF_TEXT}
                aria-describedby={helpId}
                className="w-full resize-none rounded-[20px] bg-transparent px-4 pb-2 pt-3.5 text-[17px] leading-relaxed outline-none placeholder:text-on-surface-variant focus-visible:outline-none"
                data-testid="brief-text"
              />
              <div className="flex flex-wrap items-center gap-2 px-2 pb-1.5">
                <button type="button" onClick={() => run(TEST_BRIEF_TEXT)} className="btn btn-soft min-h-10 px-3.5 text-[14px]">
                  <Zap className="size-4" aria-hidden="true" />
                  Use the test brief
                </button>
                <span className="ml-auto text-[13px] text-on-surface-variant tabular">
                  {groupIndian(text.length)} / {groupIndian(MAX_BRIEF_CHARS)}
                </span>
                <button type="button" onClick={() => void interpret(text)} disabled={!text.trim() || working} className="btn btn-ink min-h-10 px-4 text-[15px]">
                  <Wand2 className="size-4" aria-hidden="true" />
                  Interpret
                  <kbd className="hidden bg-transparent text-on-ink/70 shadow-none sm:inline-flex">
                    Ctrl <CornerDownLeft className="size-3" aria-hidden="true" />
                  </kbd>
                </button>
              </div>
            </div>

            <div aria-live="polite">
              {working && <Working step={step} />}
              {!working && result && (
                <section className="space-y-5" data-testid="brief-result">
                  <div className="flex flex-wrap items-center gap-2 text-[14px] text-on-surface-variant">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-lowest px-3 py-1 font-medium text-on-surface shadow-[inset_0_0_0_1px_var(--outline-variant)]">
                      <Check className="size-4 text-[var(--known)]" aria-hidden="true" />
                      Read by the rule parser
                    </span>
                    {ai.kind === "loading" && (
                      <span className="inline-flex items-center gap-2">
                        <span className="shimmer-text font-semibold">Checking with the AI</span>
                        <span className="typing-dots inline-flex gap-1 text-accent" aria-hidden="true">
                          <span />
                          <span />
                          <span />
                        </span>
                      </span>
                    )}
                    {ai.kind === "done" && (
                      <span>
                        + AI ({ai.model}): {ai.added ? `${ai.added} value${ai.added === 1 ? "" : "s"} added, marked AI` : "nothing to add"}
                      </span>
                    )}
                    {ai.kind === "off" && <span>AI step not configured on this server; rules only</span>}
                    {ai.kind === "failed" && <span>AI step skipped: {ai.reason}; rules only</span>}
                  </div>

                  <div className="card p-5">
                    <p className="eyebrow mb-3">Interpreted as</p>
                    {chips.length > 0 ? (
                      <ul className="flex flex-wrap gap-2" aria-label="Interpreted as">
                        {chips.map((c, i) => (
                          <li key={c.id} className="rise" style={{ "--i": i } as CSSProperties}>
                            <span
                              className={clsx(
                                "inline-flex min-h-10 items-center gap-1.5 rounded-full py-1 pl-3.5 pr-1 text-[15px]",
                                c.ai ? "bg-accent-soft text-on-surface shadow-[inset_0_0_0_1.5px_var(--accent)]" : "bg-surface-container",
                              )}
                            >
                              {c.ai && (
                                <span className="inline-flex items-center gap-0.5 text-[13px] font-bold text-accent-ink" data-testid="ai-mark">
                                  <Sparkles className="size-3.5" aria-hidden="true" />
                                  AI
                                </span>
                              )}
                              {c.label}
                              <button
                                type="button"
                                onClick={() => setResult((prev) => (prev ? { ...prev, filters: c.remove(prev.filters) } : prev))}
                                className="inline-flex size-8 items-center justify-center rounded-full transition-colors hover:bg-surface-high"
                                aria-label={`Remove ${c.label}`}
                              >
                                <X className="size-4" aria-hidden="true" />
                              </button>
                            </span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-on-surface-variant">No filter recognised yet. Try words like “women 25–34”, “Tamil”, “CTV”, “metros” or “under ₹200 CPM”.</p>
                    )}
                  </div>

                  {(result.readings.length > 0 || result.aiReadings.length > 0 || result.notes.length > 0) && (
                    <div className="card p-5">
                      <p className="eyebrow mb-3">How the words were read</p>
                      <ul className="space-y-2.5 text-[15px]">
                        {result.readings.map((r, i) => (
                          <li key={r.label} className="rise" style={{ "--i": i } as CSSProperties}>
                            <span className="inline-flex flex-wrap items-center gap-2">
                              <span className="rounded-lg bg-surface-container px-2 py-0.5 font-medium">“{r.source}”</span>
                              <ArrowRight className="size-4 text-on-surface-variant" aria-hidden="true" />
                              <span>{r.label}</span>
                            </span>
                            {r.flag && (
                              <span className="mt-1.5 flex items-start gap-2 rounded-xl bg-tertiary-container px-3 py-2 text-[14px] text-on-tertiary-container">
                                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                                <span>
                                  <span className="sr-only">Ambiguous: </span>
                                  {r.flag}
                                </span>
                              </span>
                            )}
                          </li>
                        ))}
                        {result.aiReadings.map((r, i) => (
                          <li key={`ai-${i}`} className="flex items-start gap-2 text-on-surface-variant">
                            <Sparkles className="mt-0.5 size-4 shrink-0 text-accent-ink" aria-hidden="true" />
                            <span>
                              <span className="font-semibold text-accent-ink">AI: </span>“{r.phrase}”: {r.reading}
                            </span>
                          </li>
                        ))}
                        {result.notes.map((note) => (
                          <li key={note} className="text-on-surface-variant">
                            {note}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}
              {!working && !result && (
                <p className="px-1 text-[15px] text-on-surface-variant">
                  Name who you want to reach (gender, age, income), where (metros, states), in which languages, on what screens, and a price ceiling.
                </p>
              )}
            </div>
          </div>

          <footer className="flex flex-wrap items-center gap-2 border-t border-hairline bg-surface-lowest px-6 py-4 sm:px-8">
            <p className="mr-auto text-[14px] text-on-surface-variant" aria-live="polite">
              {matches !== null && (
                <>
                  <span className="font-semibold text-on-surface tabular">{groupIndian(matches)}</span> {matches === 1 ? "property" : "properties"} would match
                </>
              )}
            </p>
            <button
              type="button"
              disabled={!result || n === 0 || working}
              onClick={() => {
                if (!result) return;
                onDraft({ ...emptyFilters(), ...result.filters });
                close();
              }}
              className="btn btn-ghost"
            >
              Edit in the filter bar first
            </button>
            <button
              type="button"
              disabled={!result || n === 0 || working}
              onClick={() => {
                if (!result) return;
                onApply({ ...emptyFilters(), ...result.filters });
                close();
              }}
              className="btn btn-ink px-6"
              data-testid="brief-apply"
            >
              Apply {n} filter{n === 1 ? "" : "s"}
            </button>
          </footer>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Working({ step }: { step: number }) {
  return (
    <div className="grain rounded-[24px] p-6" role="status">
      <div className="grain-panel flex items-center gap-4 rounded-[20px] p-4">
        <span className="relative inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-ink text-on-ink pulse-ring" aria-hidden="true">
          <Sparkles className="size-5" />
          <span className="orbit absolute inset-0">
            <span className="absolute -top-0.5 left-1/2 size-2 -translate-x-1/2 rounded-full bg-accent" />
          </span>
        </span>
        <div>
          <p className="text-[19px] font-semibold">
            <span className="shimmer-text">Generating</span>
            <span className="typing-dots ml-2 inline-flex gap-1 align-middle text-accent" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
          </p>
          <p className="text-[14px] text-on-surface-variant">Turning your words into filter values you can review.</p>
        </div>
      </div>
      <ol className="mt-4 space-y-2 px-1">
        {STEPS.map((label, i) => {
          const done = i < step;
          const now = i === step;
          return (
            <li key={label} className={clsx("flex items-center gap-3 text-[15px] transition-opacity", i > step && "opacity-45")}>
              <span
                className={clsx(
                  "inline-flex size-6 shrink-0 items-center justify-center rounded-full",
                  done ? "bg-ink text-on-ink" : "bg-surface-lowest shadow-[inset_0_0_0_1.5px_var(--outline-variant)]",
                )}
                aria-hidden="true"
              >
                {done ? <Check className="size-3.5" /> : now ? <span className="size-2 rounded-full bg-accent pulse-ring" /> : null}
              </span>
              <span className={clsx(done && "text-on-surface-variant line-through decoration-1")}>{label}</span>
              <span className="sr-only">{done ? "(done)" : now ? "(in progress)" : "(waiting)"}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
