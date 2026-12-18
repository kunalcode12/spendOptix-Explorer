"use client";
// The site header shared by every page: the mark, the pill navigation (the current page is the
// filled pill), search, the theme switch and the shortlist. The theme icon is chosen by CSS from
// <html data-theme>, so it never mismatches the page.
import clsx from "clsx";
import { BookOpen, LayoutGrid, ListChecks, Moon, Search, ShieldCheck, Sun, WifiOff } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

export function toggleTheme(): void {
  const root = document.documentElement;
  const next = root.dataset.theme === "dark" ? "light" : "dark";
  const apply = () => {
    root.dataset.theme = next;
    try {
      localStorage.setItem("theme", next);
    } catch {
      // Not remembered in private mode; the switch still works.
    }
  };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!reduce && typeof doc.startViewTransition === "function") {
    doc.startViewTransition(apply);
  } else {
    root.classList.add("theme-fade");
    apply();
    window.setTimeout(() => root.classList.remove("theme-fade"), 260);
  }
}

export function ThemeToggle({ className }: { className?: string }) {
  return (
    <button type="button" onClick={toggleTheme} className={clsx("icon-btn", className)} aria-label="Switch between light and dark theme" title="Switch theme">
      <Moon className="size-[18px] dark:hidden" aria-hidden="true" />
      <Sun className="hidden size-[18px] dark:block" aria-hidden="true" />
    </button>
  );
}

const subscribeOnline = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

export function OfflineBanner() {
  const online = useSyncExternalStore(
    subscribeOnline,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;
  return (
    <div role="status" className="mx-auto mt-3 flex w-fit max-w-[92vw] items-center gap-2 rounded-full bg-tertiary-container px-4 py-2 text-sm text-on-tertiary-container">
      <WifiOff className="size-4 shrink-0" aria-hidden="true" />
      You&apos;re offline. Filters, details and exports keep working; only the AI steps need a connection.
    </div>
  );
}

/** The SpendOptix mark: three rising bars (reach) and an accent dot. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={clsx("relative inline-flex size-10 shrink-0 items-center justify-center rounded-[14px] bg-ink text-on-ink shadow-[var(--shadow-pill)]", className)} aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
        <rect x="3" y="12.5" width="4.4" height="8.5" rx="2.2" fill="currentColor" opacity="0.5" />
        <rect x="9.8" y="8" width="4.4" height="13" rx="2.2" fill="currentColor" opacity="0.78" />
        <rect x="16.6" y="3.5" width="4.4" height="17.5" rx="2.2" fill="currentColor" />
      </svg>
      <span className="absolute -right-1 -top-1 size-3.5 rounded-full bg-accent ring-[3px] ring-[var(--surface)]" />
    </span>
  );
}

const NAV = [
  { href: "/", label: "Explore", icon: LayoutGrid },
  { href: "/quality", label: "Data quality", icon: ShieldCheck },
  { href: "/methodology", label: "Methodology", icon: BookOpen },
] as const;

function NavPills({ label, className }: { label: string; className?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className={clsx("flex items-center gap-1 rounded-full bg-surface-lowest p-1 shadow-[inset_0_0_0_1px_var(--outline-variant)]", className)}>
      {NAV.map(({ href, label: text, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        const cls = clsx(
          "inline-flex min-h-10 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[15px] font-medium transition-colors",
          active ? "bg-ink text-on-ink shadow-[var(--shadow-pill)]" : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface",
        );
        // The current page is not a link back to itself: on the explorer that would drop the filters.
        return active ? (
          <span key={href} aria-current="page" className={cls}>
            <Icon className="size-4" aria-hidden="true" />
            {text}
          </span>
        ) : (
          <Link key={href} href={href} className={cls}>
            <Icon className="size-4" aria-hidden="true" />
            {text}
          </Link>
        );
      })}
    </nav>
  );
}

export function SiteHeader({ onSearch, shortlistCount, onShortlist }: { onSearch?: () => void; shortlistCount?: number; onShortlist?: () => void }) {
  const count = shortlistCount ?? 0;
  return (
    <header className="glass sticky top-0 z-30 border-b border-hairline">
      <div className="mx-auto flex h-[72px] max-w-[1440px] items-center gap-3 px-4 sm:px-6">
        {/* The name comes from the visible words (hidden visually on phones), so speech users can say what they see. */}
        <Link href="/" className="mr-1 flex items-center gap-3 rounded-2xl">
          <Logo />
          <span className="sr-only leading-tight sm:not-sr-only sm:block">
            <span className="block text-[17px] font-semibold tracking-tight">SpendOptix</span>{" "}
            <span className="block text-[13px] text-on-surface-variant">Inventory explorer</span>
            <span className="sr-only">, home</span>
          </span>
        </Link>
        <NavPills label="Main" className="ml-2 hidden lg:flex" />
        <div className="ml-auto flex items-center gap-2">
          {onSearch && (
            <>
              <button
                type="button"
                onClick={onSearch}
                aria-keyshortcuts="Control+K Meta+K"
                className="hidden h-11 w-[min(28vw,320px)] items-center gap-2.5 rounded-full bg-surface-lowest pl-4 pr-2 text-on-surface-variant shadow-[inset_0_0_0_1px_var(--outline-variant)] transition-shadow hover:shadow-[inset_0_0_0_1px_var(--outline)] md:inline-flex"
              >
                <Search className="size-[18px] shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate text-left text-[15px]">Search properties, filters…</span>
                <kbd>Ctrl K</kbd>
              </button>
              <button type="button" onClick={onSearch} className="icon-btn md:hidden" aria-label="Search properties and filters">
                <Search className="size-[18px]" aria-hidden="true" />
              </button>
            </>
          )}
          <ThemeToggle />
          {onShortlist && (
            <button
              type="button"
              onClick={onShortlist}
              className="icon-btn relative"
              aria-label={`Shortlist plan, ${count} ${count === 1 ? "property" : "properties"}`}
              title="Shortlist plan"
            >
              <ListChecks className="size-[18px]" aria-hidden="true" />
              {count > 0 && (
                <span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent ring-2 ring-[var(--surface)] tabular">
                  {count}
                </span>
              )}
            </button>
          )}
        </div>
      </div>
      <div className="no-scrollbar relative overflow-x-auto px-4 pb-3 lg:hidden">
        <NavPills label="Main (compact)" className="w-fit" />
      </div>
    </header>
  );
}
