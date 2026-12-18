# Inventory explorer: Indian OTT, CTV, app and web ad inventory

A working explorer for the 30-row SpendOptix inventory sample, built for the Product Owner take-home (round 2). It turns the CSV into 26 researched properties and fills every field the brief asks for. Each derived value is labelled known or estimated, with its method, its confidence (High, Medium or Low) and links to its sources.

**Live app (no login):** https://spendoptix-inventory-explorer-five.vercel.app

## A 30-second tour

1. **Try the test brief.** One click turns *"Reach women 25–34 in metros, Hindi and English, on premium video, under ₹250 CPM"* into seven filters. Eight properties match, led by JioHotstar with about 41 lakh people inside the filters. Each top card says why it is in the plan.
2. **Click any card.** A large detail dialog shows every field as Known or Estimated, with its method, confidence and sources, in sections you can jump between. Charts show how the reach figure is built and how the audience splits.
3. **Shortlist with the + button, then Open plan.** Enter a budget to see impressions next to reach. **Analyze my choices** writes a short read-out of the plan from its own numbers.
4. **Describe an audience in the bar at the top, or Paste a brief.** The test sentence gives the same filters as the preset, as editable chips. Each reading of a word is listed, and interpretations are flagged.
5. **Search with Ctrl K.** Type `hotsatr`: search tolerates typos and also finds filter values ("bombay", "kids").
6. **Open Data quality.** It shows the merges, the CPM outlier, the hidden properties, the check of each MAU figure and a blind audit of the factual fields, each with a chart.

## Run it locally

You need Node.js 20.9 or later. One command installs, builds and serves the app on http://localhost:3000:

```bash
npm run go
```

For development, use `npm run dev` instead.

**Optional AI steps.** Copy `.env.example` to `.env.local` and set `GROQ_API_KEY` (free key at https://console.groq.com/keys). The key powers two optional steps: reading a brief, and the plan read-out. Without a key, briefs are read by the built-in rule parser alone and the read-out comes from templates. Each screen says which was used.

## The brief's seven UI rules

| # | Rule | How the app meets it | Checked by |
|---|---|---|---|
| 1 | OR within a filter, AND across filters | Values inside one filter widen the result. Different filters narrow it. Screen filters (platform, media, environment, price) must pass on the same CSV row, so JioHotstar's CTV floor is never mixed with its OTT row. | e2e "rule 1"; property-based test against a naive oracle (400 random filter sets) |
| 2 | No filter resets or disappears | Changes are drafts until Apply. All 11 filters are always on screen, and the URL keeps the applied state across reloads and shares. | e2e "rules 2 and 3" |
| 3 | Apply and Clear all buttons | Apply shows how many properties would match before you commit. Discard changes and Clear all (with Undo) are next to it. | e2e "rules 2 and 3" |
| 4 | True match count and average CPM | The summary counts every match, not just the visible page. It shows the average rate-card CPM and the average estimated floor. | e2e "test brief" |
| 5 | Sort on every numeric column | In the table view (one click from the cards), the Reach, Target %, CPM and Floor headers sort both ways. The Sort menu sorts the cards by the same columns, plus audience shares, MAU and name. | e2e "rule 5" |
| 6 | The empty state names the filter to loosen | It lists each single change that would bring results back, with the count each one returns. One click applies it. | e2e "rule 6" |
| 7 | The detail view shows every field, its method and confidence | The detail dialog covers screens, languages, categories, footprint, gender, age, income, affinities, budget, data-quality notes and all sources. Every value carries its Known or Estimated label and confidence, and a Method section lists the rule behind each field. | e2e "rule 7" |

## How estimates are labelled

- **Every value carries a label.** It shows its status (Known or Estimated), the rule that produced it, a one-line method, a confidence level and its sources. Sources come from a 408-row evidence ledger; each row is a page that was opened, with its URL and retrieval date.
- **Confidence comes from rules, not judgement calls:**
  - **High:** an authoritative source about this property.
  - **Medium:** a market benchmark combined with evidence about this property.
  - **Low:** a prior, stacked assumptions, or a figure the evidence questions.

  Modelled audience splits are never High. Income and floor CPMs are always Low.
- **Reach in filters** = monthly users of the property's largest matching screen × the modelled share of users inside the filters (language, place, income, gender, age). With no filters, reach equals MAU. Reach summed across rows is labelled "may overlap". For a shortlist, unique reach is shown as exact bounds: at least the largest single reach and at most the sum.
- The full method is in [docs/METHODOLOGY.md](docs/METHODOLOGY.md) and on the in-app Methodology page. That page links every rule and every source.

## Data quality handling

- **30 rows become 26 properties.** Four merges are evidenced: Aaj Tak (app row and aajtak.in), JioHotstar (OTT and CTV), JioTV+ (listed twice) and ZEE5 (OTT and CTV). Each CSV row stays a separate screen inside its property. A property's MAU is its largest screen, because the same people use several screens.
- **CPM outliers** are found with a robust z-score within each type (median and MAD; threshold 3.5, and at least 30% from the median).
  - Samsung TV Plus at ₹330 is capped at ₹295 for averages, floors and budgets. The original stays visible.
  - The web rows' ₹70 is flagged as a templated value, because 8 of 10 web rows share it.
- **India relevance** has five verdicts:

  | Verdict | Properties |
  |---|---|
  | Indian | 15 |
  | Global, localised for India | 2 (Samsung TV Plus, Xiaomi TV+) |
  | Global, available in India | 0 |
  | Foreign-focused | 5 |
  | India presence not verified | 4 |

  The last two groups (9 properties) are hidden by default behind a visible "n hidden · Show" chip. They are never dropped silently.
- **JioHotstar appears for Tamil and Telugu.** Both are core languages on its own pages (High confidence). Its South-language share of users is anchored to the company's stated figure of about 25% of viewing.
- **MAU checks.** Every CSV figure is compared with public figures:

  | Verdict | CSV rows |
  |---|---|
  | Corroborated | 5 |
  | Plausible | 6 |
  | Unverifiable | 14 |
  | Questioned | 4 |
  | Contradicted | 1 |

  The CSV value is never replaced; the verdict sets its confidence and is shown beside it.
- **No copied splits.** The build fails if two properties share a full audience profile. Where two properties share an individual split because their inputs are identical, the Data quality page lists them with the reason.
- **A blind audit measures the factual coding.** An independent agent re-coded a seeded sample of 12 properties (14 CSV rows) from primary sources, without seeing this dataset.
  - Exact agreement with the first-pass coding, frozen before any fix, was 70 of 85 judgments (82.4%). Environment and primary category matched every time.
  - All 15 disagreements were reviewed. 9 led to fixes (one partly): for example Punjabi added to Samsung TV Plus, Odia to JioHotstar, and Video removed from Eenadu's website. 6 were kept, with the reason written next to each.
  - Two rules came out of it: Foreign-focused wins when "Global, available in India" also fits, and video embedded from YouTube is not the publisher's inventory.
  - The build fails if any disagreement lacks a written resolution.

## Extras

- **Budget:** impressions = budget ÷ CPM × 1,000, at rate card and at the estimated floor. It appears in the detail dialog and in the plan.
- **Shortlist and plan:** the + button on any card or table row adds a property; the selected card is tinted. The plan shows impressions next to reach, kept apart from people, and the budget can be split equally or by reach. It exports to CSV, PDF or DOCX.
- **Analyze my choices:** a read-out of the plan covering what works, what to watch and what to try next, with a data-confidence dial. The server rebuilds the plan from the property ids and the applied filters, so the AI (when a key is set) sees only numbers the app computed. Any sentence citing a number that is not in the plan is dropped. Without a key, or if the AI fails, the same facts go through templates. The read-out always says which was used.
- **CSV export of the results:** RFC 4180, UTF-8 with a BOM so Excel opens it correctly, and safe against formula injection.
- **Paste a brief:** the rule parser always runs first. An optional AI step (Groq, `openai/gpt-oss-20b`, on the server) only fills filters the rules left empty. It never sets prices, and each value it adds carries an "AI" mark.
- **More:**
  - Shareable URLs.
  - Search (Ctrl K) over properties and filter values, with recent searches.
  - A Target % column: the share of a property's MAU inside the filters, with an index against the average.
  - Light and dark themes, a card grid or a table, and a layout that fits phones down to 320 px wide.
  - Each property shows its publisher's own app or site icon, stored with the app. The source of each icon is listed in `src/lib/icon-manifest.json`. Four properties without a usable icon show a monogram.

## Assumptions

| ID | Question | Default used |
|---|---|---|
| A1 | Do Gender, Age and Income exclude properties? | No. They rescale reach, and Affinity selects properties. An optional "Min. target share" (off by default) drops weak fits. |
| A2 | Geography | Targeting. Metros or states keep properties with users there and scale reach to that area. "National footprint only" is a separate checkbox. |
| A3 | "Premium video" | Media Video on App, OTT or CTV screens; web video is left out. It is shown as an editable, flagged chip. |
| A4 | "Under ₹250 CPM" | Floor CPM ≤ ₹250, the lowest price a seller accepts, as in the brief's mockup. A switch in the price filter changes the basis to rate card. |
| A5 | Merged rows | One property, one screen per CSV row. Screen filters must pass on one screen, and screens are not added together. |
| A6 | CSV type vs environment | Environment comes from evidence. A news app with live TV is App, not OTT (Aaj Tak). |
| A7 | What "supports a language" means | Audio (original or dubbed) or editorial text with a dedicated catalogue, section or channel. UI language and subtitles don't count. |
| A8 | Non-Indian properties | Five relevance verdicts. Foreign-focused and unverified ones are hidden by default and one click away. |
| A9 | What the detail view's counts add up to | Gender, age and income counts add up to the reach before audience filters. A step-by-step breakdown shows how the filtered reach is built. |
| A10 | Minors | The age bands cover adults. Where a property publishes an under-18 share (or serves school students, like LearnCBSE), that share is removed when an age filter is on. |
| A11 | Floor CPM | No seller publishes floors. Floor = corrected CPM × 0.80 (CTV), 0.75 (OTT), 0.70 (App) or 0.65 (Web), rounded down to ₹5. Always Low confidence. |
| A12 | Income bands | PRICE ICE 360 household-income classes, restated in 2025-26 rupees with RBI CPI and spread over the brief's monthly bands. Always Low confidence. |

## Quality checks

`npm run verify` runs every check in order:
1. Type check and lint.
2. Data reproducibility check: rebuilds the dataset from its inputs and fails on any difference or broken invariant.
3. 57 unit, invariant and property-based tests, including the plan read-out's number guard.
4. Production build.
5. 27 Playwright end-to-end tests:
   - the seven rules, the test brief and every extra;
   - axe WCAG 2.2 AA checks on 11 views in light and dark, including the detail dialog, the plan and the brief dialog;
   - two phone-size runs, one of which fails if any page is wider than the screen.
6. Secret scan.

All checks pass as of 18 Dec 2026. The end-to-end suite also passes against the live site:

```bash
E2E_BASE_URL=https://spendoptix-inventory-explorer-five.vercel.app npx playwright test
```

Lighthouse on the live site, measured 18 Dec 2026 after the redesign (two runs each):

| | Performance | Accessibility | Best practices | SEO |
|---|---|---|---|---|
| Mobile | 75–81 | 100 | 100 | 63 |
| Desktop | 99 | 100 | 100 | 63 |

- **SEO** is lower only because the site asks search engines not to index it, which is deliberate for a take-home prototype.
- **Mobile performance** is held back by the font. On the throttled mobile profile, the hero text is redrawn when the Inter optical-size font (about 200 KB) arrives, which sets LCP at 4.3–4.4 s. Loading the font through `next/font`, with a size-matched fallback, is the next step.

## How AI was used

- **In the product:** two optional steps, both described under Extras: the brief reader and the plan read-out.
  - The key stays on the server, and each answer must match a strict schema; it is validated again with Zod.
  - Requests are rate-limited and same-origin only.
  - If anything fails, the rule parser's result or the template read-out stands.
  - The read-out may cite only numbers the app computed for the plan.
- **In building it:** Claude Code (Anthropic) was used throughout:
  - planning;
  - research agents that found and opened the sources in the evidence ledger;
  - writing the code, tests and documentation;
  - an independent blind re-coding of a sample of properties, to measure agreement.

  The author set the scope and approved the defaults and trade-offs. Every figure in the app traces to an opened source or a rule in `data/rules/rules.v1.json`.

## Project layout

```
data/raw/inventory.csv          the brief's CSV, verbatim
data/curated/properties/*.json  researched facts per property, each with its sources
data/evidence/ledger.csv        408 opened sources (URL, date, what it supports)
data/audit/                     blind re-coding, the frozen first pass and a resolution per disagreement
data/rules/*.json               every heuristic, versioned (rules.v1, geo.v1)
scripts/build-data.ts           builds src/data/inventory.v1.json and checks invariants
scripts/model.ts                the audience and reach model (pure functions)
scripts/audit-snapshot.ts       freezes the first pass for the audit and prints the agreement
src/domain/                     filters, reach, sorting, brief parsing, CSV, plan, plan read-out (pure, tested)
src/components/                 the explorer UI and the reading pages' building blocks
src/app/                        pages (explorer, data quality, methodology), /api/brief and /api/analyze
public/icons/                   each publisher's app or site icon (sources in src/lib/icon-manifest.json)
tests/                          unit, invariants, property-based oracle, end-to-end
docs/                           architecture, methodology, deployment
```

## Limits and next steps

- **The model has limits:**
  - Audience splits are modelled, not measured, so they are labelled Medium or Low.
  - The model assumes gender, age and language are independent.
  - 14 of 30 MAU figures could not be checked against any public source.
- **The audit is small.** It covers 12 of 26 properties, uses one auditor (an AI agent working from primary sources), and counts exact matches only. Modelled splits are checked separately, against published benchmarks.
- **Unique reach across a shortlist** is given as bounds. A point estimate needs a measured universe and overlap data.
- **With access to seller or panel data, I would add:**
  - seller-confirmed floors;
  - Comscore or BARC demographic splits to replace priors;
  - a deduplicated reach curve.

  Each replacement would raise a field's confidence label, not change the UI.
