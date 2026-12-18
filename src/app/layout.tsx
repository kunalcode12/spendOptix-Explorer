// Inter with its optical-size axis: large numbers get the display cut automatically, same family.
import "@fontsource-variable/inter/opsz.css";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "SpendOptix · Inventory explorer",
  description:
    "Find Indian OTT, CTV, app and web inventory by platform, language, geography, price and audience. Every estimate shows its method and confidence.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // The browser bar matches the default (light) theme.
  themeColor: "#eceef1",
};

// Runs before first paint so the page never flashes the wrong theme. Light is the default, whatever
// the device's own setting; dark only when the visitor chose it with the theme switch (remembered).
const THEME_SCRIPT = `(function(){try{var d=localStorage.getItem("theme")==="dark";document.documentElement.dataset.theme=d?"dark":"light";}catch(e){document.documentElement.dataset.theme="light";}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-dvh text-on-surface antialiased">
        <div className="page-glow" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
