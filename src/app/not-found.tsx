import { ArrowRight, BookOpen, LayoutGrid, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { ReadingPage } from "@/components/page-kit";

const PAGES = [
  { href: "/", label: "Explorer", text: "Filter and compare inventory", icon: LayoutGrid },
  { href: "/quality", label: "Data quality", text: "What was wrong in the CSV", icon: ShieldCheck },
  { href: "/methodology", label: "Methodology", text: "How every number is made", icon: BookOpen },
] as const;

export default function NotFound() {
  return (
    <ReadingPage>
      <div className="card relative isolate mx-auto mt-4 max-w-4xl overflow-hidden p-8 text-center sm:p-12">
        <div aria-hidden="true" className="dot-field absolute inset-0 -z-10 [mask-image:radial-gradient(75%_65%_at_50%_0%,#000_10%,transparent_70%)]" />
        <p className="display-num text-[clamp(5rem,15vw,9.5rem)] text-on-surface-variant tabular" aria-hidden="true">
          404
        </p>
        <h1 className="display-title mt-3 text-[clamp(1.9rem,3.6vw,2.7rem)]">Page not found</h1>
        <p className="mx-auto mt-3 max-w-md text-[16.5px] text-on-surface-variant">The explorer, the data quality report and the methodology are the three pages here.</p>
        <ul className="mt-9 grid gap-3 text-left sm:grid-cols-3">
          {PAGES.map(({ href, label, text, icon: Icon }) => (
            <li key={href}>
              <Link href={href} className="lift group/nf flex h-full items-center gap-3.5 rounded-[22px] bg-surface-low p-4 hover:bg-surface-lowest">
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-[15px] bg-ink text-on-ink" aria-hidden="true">
                  <Icon className="size-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{label}</span>
                  <span className="block text-[13.5px] text-on-surface-variant">{text}</span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-on-surface-variant transition-transform group-hover/nf:translate-x-0.5" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </ReadingPage>
  );
}
