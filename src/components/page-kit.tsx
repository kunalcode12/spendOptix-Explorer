// Layout for the reading pages (data quality, methodology): the site header, a hero with headline
// numbers, titled sections, cards and the footer. Server components; the only client code on these
// pages is the header and the "on this page" pills.
import clsx from "clsx";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Logo, SiteHeader } from "@/components/header";
import { IconBadge } from "@/components/ui";
import { dataset } from "@/lib/data";

export function ReadingPage({ children }: { children: ReactNode }) {
  return (
    <div className="reading-page min-h-dvh">
      <a href="#main" className="sr-only-focusable fixed left-4 top-4 z-50 rounded-full bg-ink px-5 py-3 font-semibold text-on-ink">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="mx-auto max-w-[1440px] px-4 pb-24 pt-5 outline-none sm:px-6">
        {children}
        <SiteFooter />
      </main>
    </div>
  );
}

export interface HeroStat {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
}

export function PageHero({
  eyebrow,
  icon,
  title,
  lead,
  stats,
  aside,
}: {
  eyebrow: string;
  icon: ReactNode;
  title: ReactNode;
  lead: ReactNode;
  stats?: readonly HeroStat[];
  aside?: ReactNode;
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(380px,1fr)]">
      <div className="card rise relative isolate flex flex-col overflow-hidden p-6 sm:p-9">
        <div aria-hidden="true" className="dot-field absolute inset-0 -z-10 [mask-image:radial-gradient(110%_85%_at_100%_0%,#000_5%,transparent_62%)]" />
        <p className="eyebrow flex items-center gap-2.5">
          <span className="inline-flex size-7 items-center justify-center rounded-full bg-ink text-on-ink" aria-hidden="true">
            {icon}
          </span>
          {eyebrow}
        </p>
        <h1 className="display-title mt-5 text-[clamp(2.6rem,5.6vw,4.6rem)]">{title}</h1>
        <div className="mb-9 mt-5 max-w-[64ch] space-y-3 text-[17px] leading-relaxed text-on-surface-variant">{lead}</div>
        {stats && (
          <dl className="mt-auto grid grid-cols-2 gap-x-6 gap-y-6 border-t border-hairline pt-7 md:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="min-w-0">
                <dt className="text-[13.5px] font-medium text-on-surface-variant">{s.label}</dt>
                <dd className="display-num mt-2 text-[clamp(2.1rem,3.4vw,2.9rem)] tabular">{s.value}</dd>
                {s.sub && <dd className="mt-1.5 text-[13px] leading-snug text-on-surface-variant">{s.sub}</dd>}
              </div>
            ))}
          </dl>
        )}
      </div>
      {aside}
    </div>
  );
}

/** A titled page section; its id is the anchor the "on this page" pills and other pages link to. */
export function Section({
  id,
  icon,
  eyebrow,
  title,
  lead,
  aside,
  children,
  className,
}: {
  id: string;
  icon: ReactNode;
  eyebrow?: string;
  title: ReactNode;
  lead?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const h = `${id}-title`;
  return (
    <section id={id} aria-labelledby={h} className={clsx("scroll-mt-40 pt-14", className)}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-4 px-1">
        <div className="flex min-w-0 items-center gap-4">
          <IconBadge tone="ink" className="size-12 rounded-[18px]">
            {icon}
          </IconBadge>
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow">{eyebrow}</p>}
            <h2 id={h} className="display-title mt-1 text-[clamp(1.7rem,2.8vw,2.4rem)]">
              {title}
            </h2>
          </div>
        </div>
        {aside}
      </div>
      {lead && <div className="mb-6 max-w-[78ch] space-y-2 px-1 text-[16.5px] leading-relaxed text-on-surface-variant">{lead}</div>}
      {children}
    </section>
  );
}

/** A white card with an optional icon title row. */
export function Card({
  title,
  icon,
  meta,
  children,
  className,
  level = 3,
  id,
  tone = "neutral",
  style,
}: {
  title?: ReactNode;
  icon?: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  className?: string;
  level?: 3 | 4;
  id?: string;
  tone?: "neutral" | "accent" | "ink" | "warn";
  style?: CSSProperties;
}) {
  const H = level === 3 ? "h3" : "h4";
  return (
    <div id={id} className={clsx("card p-5 sm:p-6", className)} style={style}>
      {title && (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {icon && <IconBadge tone={tone}>{icon}</IconBadge>}
            <H className="text-[17.5px] font-semibold leading-snug tracking-tight">{title}</H>
          </div>
          {meta}
        </div>
      )}
      {children}
    </div>
  );
}

/** A link styled as a small pill, for "see also" links between sections and pages. */
export function PillLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={clsx(
        "group/pl inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface-container px-3.5 text-[14px] font-medium text-on-surface transition-colors hover:bg-ink hover:text-on-ink",
        className,
      )}
    >
      {children}
      <ArrowUpRight className="size-3.5 transition-transform group-hover/pl:-translate-y-px group-hover/pl:translate-x-px" aria-hidden="true" />
    </Link>
  );
}

export function SiteFooter() {
  return (
    <footer className="card mt-16 flex flex-col gap-5 p-6 text-[14px] text-on-surface-variant sm:p-7">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Logo />
          <div>
            <p className="font-semibold text-on-surface">SpendOptix inventory explorer</p>
            <p className="tabular">
              Data {dataset.version} · CSV sha256 {dataset.csvSha256.slice(0, 12)}… · {dataset.evidence.length} evidence rows retrieved by {dataset.retrieved}
            </p>
          </div>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-2">
          <Link className="btn btn-outline min-h-10 text-[14px]" href="/">
            Explorer
          </Link>
          <Link className="btn btn-outline min-h-10 text-[14px]" href="/methodology">
            Methodology
          </Link>
          <Link className="btn btn-outline min-h-10 text-[14px]" href="/quality">
            Data quality
          </Link>
        </nav>
      </div>
      <p className="leading-relaxed">
        Take-home prototype for the SpendOptix Product Owner assignment, built on the brief&apos;s 30-row sample. Not an official SpendOptix product. App icons are the
        publishers&apos; own store or site icons, shown only to identify each listing; they belong to their owners.
      </p>
    </footer>
  );
}
