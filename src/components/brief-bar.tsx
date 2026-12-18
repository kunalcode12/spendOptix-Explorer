"use client";
// The hero: one line to describe an audience in plain words. Enter opens the brief reader with the
// text already being interpreted; the test brief applies in one click; examples are briefs the rule
// parser reads without AI, so they work on a server with no key.
import { ArrowUp, ClipboardPaste, Sparkles, Zap } from "lucide-react";
import { useId, useState } from "react";
import { MAX_BRIEF_CHARS } from "@/domain/brief-rules";
import { groupIndian } from "@/domain/format";

const EXAMPLES = ["Tamil and Telugu viewers on CTV", "Hindi news readers in Delhi and Mumbai", "Affluent English viewers on connected TV", "Students preparing for exams, Hindi"];

export function BriefBar({
  onInterpret,
  onOpenDialog,
  onTestBrief,
  stats,
}: {
  onInterpret: (text: string) => void;
  onOpenDialog: () => void;
  onTestBrief: () => void;
  stats: { properties: number; rows: number; evidence: number };
}) {
  const [text, setText] = useState("");
  const inputId = useId();
  const submit = () => {
    const t = text.trim();
    if (t) onInterpret(t);
  };
  return (
    <section aria-labelledby="hero-title" className="relative pt-4 sm:pt-8">
      <div className="mx-auto max-w-4xl text-center">
        <p className="eyebrow inline-flex items-center gap-2">
          <span className="inline-block size-1.5 rounded-full bg-accent" aria-hidden="true" />
          Indian OTT, CTV, app and web inventory
        </p>
        <h1 id="hero-title" className="display-title mt-3 text-[clamp(2.1rem,4.6vw,3.6rem)]">
          Who would you like to <span className="text-accent-ink">reach</span> today?
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-[17px] text-on-surface-variant">
          {stats.properties} properties from {stats.rows} CSV rows, {groupIndian(stats.evidence)} cited sources. Every estimate is labelled with its method and confidence.
        </p>
      </div>

      <form
        className="ai-ring glass mx-auto mt-7 flex max-w-3xl items-center gap-2 rounded-full p-2 pl-4 shadow-[var(--shadow-card)] sm:pl-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-ink" aria-hidden="true">
          <Sparkles className="size-[18px]" />
        </span>
        <label htmlFor={inputId} className="sr-only">
          Describe the audience you want to reach
        </label>
        <input
          id={inputId}
          value={text}
          maxLength={MAX_BRIEF_CHARS}
          onChange={(e) => setText(e.target.value)}
          placeholder="Describe your audience… e.g. women 25–34 in metros, Hindi, under ₹250 CPM"
          autoComplete="off"
          className="h-12 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-on-surface-variant focus-visible:outline-none sm:text-[17px]"
        />
        <button type="submit" disabled={!text.trim()} className="btn btn-ink h-12 shrink-0 px-5">
          <span className="hidden sm:inline">Interpret</span>
          <ArrowUp className="size-[18px]" aria-hidden="true" />
          <span className="sr-only sm:hidden">Interpret</span>
        </button>
      </form>

      <div className="mx-auto mt-4 flex max-w-3xl flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={onTestBrief} className="btn btn-accent min-h-10 px-4 text-[15px]" data-testid="test-brief">
          <Zap className="size-4" aria-hidden="true" />
          Try the test brief
        </button>
        <button type="button" onClick={onOpenDialog} className="btn btn-outline min-h-10 px-4 text-[15px]">
          <ClipboardPaste className="size-4" aria-hidden="true" />
          Paste a brief
        </button>
        <span className="mx-1 hidden h-5 w-px bg-outline-variant sm:inline-block" aria-hidden="true" />
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => onInterpret(ex)}
            className="min-h-10 rounded-full px-3.5 text-[14px] text-on-surface-variant transition-colors hover:bg-surface-lowest hover:text-on-surface"
          >
            “{ex}”
          </button>
        ))}
      </div>
    </section>
  );
}
