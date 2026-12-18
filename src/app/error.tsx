"use client";
// Error boundary for every page: a plain explanation and a retry, never a blank screen. Kept light:
// it must not pull the dataset into every page's client code.
import { House, RotateCcw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error.digest ?? error.name);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-[80dvh] max-w-2xl items-center px-4 py-16">
      <div className="card relative isolate w-full overflow-hidden p-8 sm:p-11">
        <div aria-hidden="true" className="dot-field absolute inset-0 -z-10 [mask-image:radial-gradient(80%_70%_at_100%_0%,#000_10%,transparent_70%)]" />
        <span className="inline-flex size-12 items-center justify-center rounded-[16px] bg-tertiary-container text-on-tertiary-container" aria-hidden="true">
          <TriangleAlert className="size-6" />
        </span>
        <h1 className="display-title mt-5 text-[clamp(1.8rem,3.4vw,2.5rem)]">Something went wrong on this page</h1>
        <p className="mt-3 text-[16.5px] leading-relaxed text-on-surface-variant">
          Your filters live in the address bar, so nothing is lost. Try again, or start over from the explorer.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <button type="button" onClick={reset} className="btn btn-ink">
            <RotateCcw className="size-4" aria-hidden="true" />
            Try again
          </button>
          <Link href="/" className="btn btn-outline">
            <House className="size-4" aria-hidden="true" />
            Back to the explorer
          </Link>
        </div>
      </div>
    </main>
  );
}
