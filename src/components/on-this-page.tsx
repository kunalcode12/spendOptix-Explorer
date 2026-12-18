"use client";
// "On this page" pills for the reading pages. The pill of the section in view is filled, like the
// header's page pills, and kept in view when the row scrolls sideways. Without JavaScript they are
// plain anchor links.
import clsx from "clsx";
import { useEffect, useRef, useState, type ReactNode } from "react";

export interface TocItem {
  id: string;
  label: string;
  icon?: ReactNode;
  count?: number;
}

/** A section counts as current once its top passes this line (px from the top of the window). */
const LINE = 220;

export function OnThisPage({ items }: { items: readonly TocItem[] }) {
  const [active, setActive] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const ids = items.map((i) => i.id).join(" ");

  useEffect(() => {
    const list = ids.split(" ");
    let raf = 0;
    const update = () => {
      raf = 0;
      let current: string | null = null;
      for (const id of list) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= LINE) current = id;
      }
      const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      if (atBottom && current) current = list[list.length - 1] ?? current;
      setActive(current);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("hashchange", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.removeEventListener("hashchange", schedule);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ids]);

  useEffect(() => {
    const list = listRef.current;
    const el = active ? list?.querySelector<HTMLElement>(`[data-toc="${active}"]`) : null;
    if (!list || !el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollTo({ left: el.offsetLeft - (list.clientWidth - el.offsetWidth) / 2, behavior: reduce ? "auto" : "smooth" });
  }, [active]);

  return (
    <nav
      aria-label="On this page"
      className="z-20 -mx-4 mt-4 px-3 py-1.5 sm:-mx-6 sm:px-5 lg:sticky lg:top-[72px] lg:bg-[color-mix(in_oklab,var(--surface)_82%,transparent)] lg:backdrop-blur-xl"
    >
      <ul ref={listRef} className="no-scrollbar relative flex gap-2 overflow-x-auto p-1.5">
        {items.map((it) => {
          const on = it.id === active;
          return (
            <li key={it.id} className="shrink-0">
              <a
                href={`#${it.id}`}
                data-toc={it.id}
                aria-current={on ? "true" : undefined}
                className={clsx(
                  "inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[14.5px] font-medium transition-[background-color,color,box-shadow] duration-200",
                  on
                    ? "bg-ink text-on-ink shadow-[var(--shadow-pill)]"
                    : "bg-surface-lowest text-on-surface-variant shadow-[inset_0_0_0_1px_var(--outline-variant)] hover:text-on-surface hover:shadow-[inset_0_0_0_1px_var(--outline)]",
                )}
              >
                {it.icon}
                {it.label}
                {it.count !== undefined && (
                  <span className={clsx("rounded-full px-1.5 text-[12px] font-semibold leading-5 tabular", on ? "bg-[color-mix(in_oklab,var(--on-ink)_20%,var(--ink))]" : "bg-surface-container text-on-surface")}>
                    {it.count}
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
