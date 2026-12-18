# Architecture

The app is a Next.js 16 project (App Router, TypeScript strict) deployed on Vercel. It has no database and no login. The design follows four ideas:

1. **The dataset is built offline and versioned.**
   - A script turns the CSV, the curated research and the rules into one JSON file.
   - The build fails if the file cannot be reproduced from its inputs or breaks an invariant.
2. **Logic lives in a pure domain layer.** Filtering, reach, sorting, brief parsing, CSV and the plan are plain TypeScript functions. The UI, the exports and the tests call the same functions, so a number on screen, in a CSV and in a test cannot disagree.
3. **The UI holds state; the domain computes.** The explorer keeps draft and applied filters and derives everything else from them.
4. **Two small server routes** run the optional AI steps: reading a brief, and the plan read-out ("Analyze my choices"). The key never reaches the browser, and both steps fall back to rules when there is no key.

## Data pipeline

```mermaid
flowchart LR
  csv["data/raw/inventory.csv<br/>(the brief's 30 rows, verbatim)"]
  curated["data/curated/properties/*.json<br/>(facts per property, each with sources)"]
  ledger["data/evidence/ledger.csv<br/>(408 opened sources)"]
  rules["data/rules/rules.v1.json, geo.v1.json<br/>(every heuristic, versioned)"]
  audit["data/audit/*.v1.json<br/>(blind re-coding, frozen first pass,<br/>a resolution per disagreement)"]
  build["scripts/build-data.ts<br/>+ scripts/model.ts (audience and reach model)"]
  json["src/data/inventory.v1.json"]
  checks{{"invariants + Zod schema<br/>+ reproducibility check"}}
  app["Next.js app"]

  csv --> build
  curated --> build
  ledger --> build
  rules --> build
  audit --> build
  build --> json
  json --> checks
  checks -->|pass| app
  checks -->|fail| stop["build fails"]
```

- `npm run data` rebuilds the dataset. `npm run data:check` rebuilds it in memory and fails if the committed file differs, so every number can be reproduced from its inputs. Nothing is random.
- The build also produces the quality issues, the MAU verdicts, the CPM outlier statistics, the blind-audit agreement, 15 benchmark checks and 8 sensitivity runs. The Data quality and Methodology pages show them.
- The build script fails on any broken invariant, for example:
  - a CSV row not assigned to exactly one property;
  - a value outside the canonical lists (Zod schema);
  - shares that don't sum to 100, or a negative share;
  - a floor above its CPM, or an MAU below 1;
  - two properties with the same full audience profile;
  - a source id missing from the ledger;
  - unfiltered reach not equal to MAU;
  - the test brief returning nothing;
  - JioHotstar missing from a Tamil or Telugu search;
  - an audit whose sample differs from the seeded sample, or a disagreement without a written resolution.
- The invariant tests (`tests/invariants`) add more checks: a modelled split is never High, income is always Low, every High value has a source, users of unverified languages never match a language filter, and the audit's counts add up.

## Runtime

```mermaid
flowchart LR
  subgraph Browser
    ui["Explorer (client component)<br/>draft and applied filters, detail dialog, shortlist plan"]
    domain["src/domain<br/>filters · reach · sort · explain · csv · plan · insights · brief-rules"]
    store[("localStorage<br/>shortlist, recent searches, theme, grid or table")]
    ui --> domain
    ui <--> store
  end
  subgraph Vercel["Next.js on Vercel"]
    page["/ (dynamic)<br/>reads the query string, renders filtered results"]
    static["/quality, /methodology (static)"]
    api["/api/brief (POST, Node runtime)"]
    analyze["/api/analyze (POST, Node runtime)"]
  end
  groq["Groq API<br/>openai/gpt-oss-20b"]

  ui -- "first load and shared links" --> page
  ui -- "paste a brief" --> api
  ui -- "Analyze my choices" --> analyze
  api -- "strict JSON schema, 9 s timeout" --> groq
  analyze -- "strict JSON schema, 12 s timeout" --> groq
```

- **Shareable state.** The applied filters, the sort and the open property live in the query string:
  - list filters: `lang`, `env`, `pl`, `mt`, `metro`, `st`, `cat`, `aff`, `g`, `age`, `inc`;
  - other filters: `nat` (national footprint only), `pmin`, `pmax`, `pb` (price basis), `mts` (minimum target share), `fx` (show hidden);
  - view: `sort`, `dir`, and `p` (the open property).

  The server page decodes the query string, so a shared link renders already filtered. The client keeps the URL in sync with `history.replaceState`. Decoding is strict: unknown values are dropped and numbers are range-checked.
- **Bundled data.** The dataset ships with the page (about 440 KB of JSON before compression). At this size, bundling makes every filter change instant and the app works offline once loaded. A larger inventory would move filtering to the server or to an edge index (see "Scaling" below).
- **Local storage.** Only the shortlist, recent searches, the theme and the results layout (grid or table) are stored locally. Nothing personal is collected.

## Front end

| File | What it holds |
|---|---|
| `src/components/explorer.tsx` | Page state: draft and applied filters, sort, open property, shortlist, budget. Wires the parts below. |
| `src/components/header.tsx` | The site header shared by every page: logo, page pills, search, theme switch, shortlist button. |
| `src/components/brief-bar.tsx`, `brief-dialog.tsx` | The audience bar at the top, and the brief reader with its staged loader. |
| `src/components/filter-panel.tsx` | The filter card: a pill per filter, popovers with counts, drafted chips and the Apply bar. |
| `src/components/results.tsx` | The four summary tiles (rule 4), the toolbar, the card grid, the sortable table (rule 5), pagination and the empty state (rule 6). |
| `src/components/detail-modal.tsx` | The detail dialog (rule 7): sections with a menu, charts, budget, screens, method and sources. |
| `src/components/shortlist.tsx`, `plan-insights.tsx` | The shortlist dock, the plan dialog and the "Analyze my choices" read-out. |
| `src/components/omnibox.tsx` | Ctrl K search. |
| `src/components/charts.tsx`, `ui.tsx` | Charts (strip plot, gauge, dot matrix, segmented and striped bars) and shared badges, tags and icons. Every chart prints its numbers. |
| `src/components/page-kit.tsx`, `on-this-page.tsx` | The Data quality and Methodology pages: hero, sections, cards, footer, and the section menu that follows the scroll. |
| `src/app/globals.css` | Design tokens for light and dark, and the shared surfaces (cards, glass, grain, stripes, motion). Motion is switched off under "reduce motion". |
| `public/icons/`, `src/lib/icon-manifest.json` | Each publisher's icon, stored with the app, and where each came from. |

## Paste a brief

```mermaid
sequenceDiagram
  actor P as Planner
  participant D as Brief dialog (browser)
  participant R as Rule parser (browser)
  participant A as /api/brief (server)
  participant G as Groq

  P->>D: paste text (max 2,000 characters)
  D->>R: parseBrief(text)
  R-->>D: filters + how each phrase was read (flags on interpretations)
  D-->>P: editable chips at once
  D->>A: POST {text}
  A->>A: same-origin? JSON? size? rate limit? key set?
  A->>G: system prompt + brief between tags, strict JSON schema
  G-->>A: list values + readings
  A->>A: validate again with Zod
  A-->>D: ok + values, or ok:false + reason
  D->>D: mergeAi: fill only filters the rules left empty
  D-->>P: AI values marked "AI"; Apply when ready
```

- The rule parser always runs first and its result is shown at once. The AI can only add values from the fixed lists, and only to filters the rules left empty.
- If the rules set any metro or state, or any platform or environment, the AI may not add to that group. This stops it from widening a geography the planner named.
- It never sets prices or numbers. Nothing applies until the planner clicks Apply.
- The brief is treated as data: it is sent between tags with an instruction not to follow anything inside it.

## Analyze my choices

```mermaid
sequenceDiagram
  actor P as Planner
  participant D as Plan dialog (browser)
  participant A as /api/analyze (server)
  participant G as Groq

  P->>D: Analyze my choices
  D->>A: POST {ids, state (the page's query string), budget, allocation}
  A->>A: same-origin? JSON? size? valid ids?
  A->>A: decode the filters, rebuild the plan, format its facts (src/domain/insights.ts)
  alt no key, empty plan or rate limit
    A-->>D: template read-out + the reason
  else
    A->>G: system prompt + facts between tags, strict JSON schema
    G-->>A: headline, summary, three short lists
    A->>A: Zod, then the number guard
    A-->>D: AI read-out, or the template read-out + the reason
  end
  D-->>P: staged loader, then the read-out with its source labelled
```

- **The server never trusts numbers from the browser.** It rebuilds the plan from the property ids and the applied filters, with the same pure functions the page uses.
- **The AI may cite only the plan's own numbers.** The number guard collects every number written in the facts. A sentence that cites any other number is dropped, and the read-out shows how many were dropped. If the headline or the summary cites one, the whole answer is rejected and the template read-out is used instead.
- **The templates** (`ruleInsights`) read the same facts. They cover concentration on one property, related properties whose audiences overlap, Low-confidence reach, impressions per person, and an equal versus by-reach split. A unit test checks that the templates themselves pass the number guard.
- **The browser shows the work.** It shows three steps for at least 2.6 seconds, then types the answer out; reduced motion shows it at once. If the plan changes afterwards, a note asks for a fresh read-out.

## Domain model

| Concept | What it is |
|---|---|
| Property | One canonical brand (26). Holds aliases, owner, India relevance, languages with depth (core, full or partial), categories, footprint, affinities, the modelled audience and data-quality flags. |
| Surface | One CSV row: environment, platforms, media types, CPM (original and corrected), floor, MAU and its verdict. A property has 1–2 surfaces. |
| Provenance | On every value: `{status: known or estimated, ruleId, method, confidence, sources[]}`. |
| Match | A property that passes the filters: its passing surfaces, the lead surface (the largest MAU among them), and the reach breakdown (language × place × income × gender × age). |

Filters fall into three kinds:

| Kind | Filters | Behaviour |
|---|---|---|
| Screen | Platform, media type, environment, price | All must pass on the **same** surface. |
| Property | Category, language, geography, affinity | Select properties. Language and geography also scale reach. |
| Audience | Gender, age, income | Scale reach; never remove a property. The optional "Min. target share" can drop weak fits. |

## Security

- **Headers:** a Content-Security-Policy without `eval` (`default-src 'self'`, `frame-ancestors 'none'`), HSTS, nosniff, a strict referrer policy, `X-Frame-Options: DENY`, and a Permissions-Policy that turns off camera, microphone, geolocation, payment and USB.
- **API guards** (shared by both routes, in `src/lib/api-guard.ts`):
  - POST only, and the Origin must match the Host (otherwise 403);
  - JSON only (otherwise 415);
  - a body cap (413), then Zod validation (400):
    - `/api/brief`: 3–2,000 characters;
    - `/api/analyze`: 1–50 property ids of the form `[a-z0-9-]`, and a query string of at most 2,000 characters;
  - a per-IP and global rate limit: `/api/brief` answers 429; `/api/analyze` falls back to the template read-out;
  - a timeout (9 s for a brief, 12 s for a read-out), and a schema check on the model's answer.
- **Secrets** live only in environment variables. `.env.example` is committed with empty values. `npm run scan:secrets` scans every tracked file for key patterns and checks that `.env.local` and the private notes are ignored by git.
- **CSV exports** neutralise cells that start with `=`, `+`, `-`, `@`, a tab or a carriage return (formula injection), and follow RFC 4180.

## Testing

| Layer | Tool | What it covers |
|---|---|---|
| Invariants | Vitest | The dataset contract: schema, CSV rows each used once, sums, floors, unique profiles, provenance. |
| Unit | Vitest | Each of the 7 rules in the domain layer; the test brief; JioHotstar in Tamil and Telugu; the Aaj Tak merge; CSV quoting and injection; URL round trip; brief parsing; AI merge; budget split; the plan read-out (facts, templates and the number guard). |
| Property-based | fast-check | 400 random filter sets (fixed seed) against a naive oracle: OR widens, AND narrows, reach stays within bounds, results are deterministic. |
| End to end | Playwright | The 7 rules in a real browser (rule 5 in the table view and the sort menu); the test-brief path; the brief bar and paste a brief (with a mocked AI); CSV download; the + button and the shortlist plan; Analyze my choices (a mocked AI answer, then a failed service); search; theme; the reading pages' section menu and evidence filter; API guards for both routes; security headers; phones, including a check that no page is wider than the screen. |
| Accessibility | axe-core | WCAG 2.2 AA on 11 views: the explorer, the table view, the detail dialog, the plan with a read-out, the brief dialog, dark mode, and Data quality and Methodology in light and dark. Entry animations are off during the check. |

`npm run verify` runs all of it, plus the type check, lint, the data reproducibility check, the production build and the secret scan. Setting `E2E_BASE_URL` runs the end-to-end suite against a deployed site.

## Key decisions

| Decision | Why | Trade-off |
|---|---|---|
| Build the dataset offline into versioned JSON | Reproducible, reviewable in diffs, no runtime dependencies | A data change needs a rebuild and redeploy |
| One surface per CSV row inside a property | Keeps each screen's price and MAU honest when filtering | A slightly more complex model than flat rows |
| Rules in JSON, not in code | Every assumption is in one reviewable file, with sources | Code must read the rules defensively (they are schema-checked) |
| Unique shortlist reach as bounds | No public data on audience overlap between these properties | Less precise than a point estimate, but never wrong |
| Rule parser first, AI second and marked | Works with no key, is deterministic for the test brief, and keeps the AI from overriding explicit words | The AI cannot correct a wrong rule reading; the planner edits chips instead |
| Dynamic home page | Shared links render already filtered on the server | Not cached as a static page; Lighthouse still measures a desktop LCP of 0.26 s on the live site |

## Scaling beyond the sample

- **Data:** with thousands of properties, the JSON would move to a database (Postgres) with the same schema and provenance columns. Filtering would run on the server, with option counts computed by SQL.
- **Ingestion:** the curated files would become a review queue. A researcher's change would carry its sources, and the same invariants would run in CI before it is published.
- **Model:** panel data (Comscore, BARC) would replace priors field by field. Confidence labels would rise accordingly, and the UI would not change.
