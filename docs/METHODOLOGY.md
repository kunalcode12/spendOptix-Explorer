# Methodology

How each field is filled, how reach is computed, how confidence is assigned, and how the results were checked.

- Every parameter below lives in `data/rules/rules.v1.json` and `data/rules/geo.v1.json`. Changing one changes the dataset on the next `npm run data`. Nothing is random, so the same inputs always give the same output.
- Every source has a row in `data/evidence/ledger.csv` (408 rows), with its URL and retrieval date.
- The in-app Methodology page shows the same content with links to every rule and source.

## Principles

1. **Research, don't recall.** A fact enters the dataset only with a source that was opened and read. Search-result snippets are leads, not sources.
2. **Unknown stays unknown.**
   - A missing fact is labelled "unknown", or the value is estimated by a stated rule and labelled Estimated.
   - It is never filled with a plausible guess presented as fact.
   - CSV values are never overwritten.
3. **Rules, not judgement calls.** Estimates come from rules in a versioned file, and confidence is assigned by those rules too.
4. **Everything is labelled.** Each value carries `status` (known or estimated), `ruleId`, a one-line `method`, `confidence` and `sources`.

## Confidence

| Level | When it applies |
|---|---|
| High | An authoritative source about this property: company disclosure, audited panel, app store, owner site. |
| Medium | A market benchmark combined with evidence about this property, or a plausible but unconfirmed figure. |
| Low | A prior, stacked assumptions, or a figure that the evidence questions. |

- Modelled audience splits are never High. Income splits and floor CPMs are always Low.
- Across the dataset, 650 values carry a label: 284 High (44%), 214 Medium (33%) and 152 Low (23%); 267 are known and 383 estimated. The Data quality page breaks this down by field.

## From CSV rows to properties

- **Merges.** The 30 rows become 26 properties through a curated, evidenced merge map, not string matching (string matching missed the Aaj Tak pair).

  | Property | Rows | Why |
  |---|---|---|
  | Aaj Tak | 3, 30 | App and website of the same brand (the brief's own example) |
  | JioHotstar | 1, 12 | OTT and CTV listings |
  | JioTV+ | 6, 13 | The same app listed twice; the identical 18M is one audience |
  | ZEE5 | 4, 19 | OTT and CTV listings |

  Jio Set-Top Box is kept separate from JioTV+ (a device, not the app) and linked as related.
- **Surfaces.**
  - Each CSV row stays a separate *surface* (screen) inside its property, with its own environment, platforms, media types, CPM, floor and MAU.
  - Screen filters must pass on one surface.
  - A property's MAU is its largest matching surface, because the same people use several screens.

## Fields

| Field | Rule | Typical confidence |
|---|---|---|
| Environment | A CTV row is CTV and a web row is Web/mWeb. An OTT row is OTT if the product streams a catalogue, or App if it is a publisher or utility app where video is secondary (the Aaj Tak app is App). | High or Medium |
| Platforms | Where the product is published: app stores, TV app stores, the website. | High or Medium |
| Media types | Listed only when evidenced for that screen (ad formats, a rate card, a video catalogue). A web row with no evidence of either is Display on the strength of the rate card alone (Low). Video embedded from YouTube does not count: those ads are YouTube's to sell. | Medium |
| Languages | Audio (original or dubbed) or editorial text in the language, with a dedicated catalogue, section or channel. UI language and subtitles don't count. Each language has a depth: **core** (a main language), **full** (a dedicated catalogue or section) or **partial** (a thin dubbed or translated slice). All depths match the language filter. | High or Medium |
| Categories | One primary category (the main vertical). Secondary categories only for real product lines: verticals, licensed rights, or channel genres on an aggregator. Sections of a news site become affinities, not categories. **Regional** applies if the main language is not Hindi or English, or regional languages are at least 40% of the property. | High or Medium |
| Affinities | A fixed list of 12, each with a content rule. For example, Cricket fans requires live cricket (streams, live scores or ball-by-ball) or cricket as the main focus. | High or Medium |
| Footprint | National if available and marketed India-wide; otherwise named home states (from editions, channels and headquarters). | High, Medium or Low |
| India relevance | Five verdicts: Indian; Global, localised for India; Global, available in India; Foreign-focused; India presence not verified. The last two are hidden by default behind a visible chip. When both "Foreign-focused" and "Global, available in India" fit, Foreign-focused is used: being reachable does not make a foreign catalogue Indian inventory. | High or Medium |

### CPM, outliers and floors

- **Outliers.** Within each CSV type, a robust z-score uses the median and the MAD (scaled by 0.6745). A CPM is an outlier if |z| > 3.5 **and** it is at least 30% away from the type median.
  - An outlier's *effective* CPM is capped at median + 3.5·MAD/0.6745, rounded down to ₹5. The effective CPM is used for averages, floors and budgets; the original stays visible.
  - Only Samsung TV Plus is flagged: ₹330 → ₹295.
  - Why robust z rather than Tukey's IQR: with 10 rows per type and many ties, the IQR rule flags 7 rows (4 OTT, 1 CTV, 2 web) against 1 for the robust rule. The Data quality page shows that comparison.
- **Templated values.** When at least 60% of a type's rows share one value, that value gets Low confidence. Here, 8 of 10 web rows are exactly ₹70.
- **Floors.** No seller publishes floors. Floor = effective CPM × 0.80 (CTV), 0.75 (OTT), 0.70 (App) or 0.65 (Web/mWeb), rounded down to ₹5. It is never above the original or effective CPM. Premium CTV sells closest to rate card, open web furthest. Always Low confidence: it is a policy, not a fact.

### MAU checks

Each CSV MAU is compared with the best public figure. The CSV value is never replaced; the verdict sets its confidence and is shown beside it.

| Verdict | Rule | Confidence | CSV rows |
|---|---|---|---|
| Corroborated | An audited panel or company figure from 2024 or later within 0.5–2× of the CSV | High | 5 |
| Plausible | Older, network-level or proxy figures consistent with the CSV | Medium | 6 |
| Unverifiable | No comparable public figure found | Medium | 14 |
| Questioned | Above an upper-bound proxy (for example monthly India visits), by less than 2× | Low | 4 |
| Contradicted | More than 2× away from the best public figure | Low | 1 |

## Audience model

Splits are modelled from public benchmarks, adjusted by evidence about each property. They are never copied between properties. The build fails if two properties share a full audience profile.

### Language mix

- **The language base depends on the screen:**
  - phone and app video: Google's 2020 data on preferred language for online video;
  - CTV: first language of CTV viewers (WPP Media, The Trade Desk and Ormax, 2026);
  - web: digital news users by language (KPMG–Google, 2021 projection, with the census used to split "other").
- **Depth weights.** Each supported language's base is weighted by depth: core 1.0, full 0.25 (capped at 0.25 × the mean core base), partial 0.05. The weights are then normalised.
- **Company anchors** replace the model where a company states its mix: JioHotstar's South languages are about 25% of viewing, and ZEE5's non-Hindi languages are about 50% of consumption.
- **Regional properties.** A language counts in proportion to how many of its internet users live in the property's home states (×0.1 elsewhere). A South-Indian platform's Hindi slice is not sized on all of India's Hindi users.
- A property with no verified language from the brief's list gets an "Unknown" mix that never matches a language filter.
- **Partly verified line-ups.** Where only some languages could be verified (Xiaomi TV+: Hindi only), the screen's benchmark mix is kept as it is. The verified languages count, and the rest (38% for Xiaomi TV+) is shown as "Not verified" and matches no language filter.

### Place

- Places are 44 *atoms*: the 8 metros, plus the rest of each of the 36 states and union territories. Picking Maharashtra and Mumbai never counts Mumbai twice.
- **For each language,** users are spread by:
  - Census 2011 speakers by state (mother tongue; Hindi and English also as second and third languages);
  - each metro's language composition;
  - 2026 state populations;
  - internet use (TRAI subscriptions per 100 people, capped at the national urban level of 129.03, because multi-SIM counts exceed 100).
- **English is more urban.** Metro English = state English share × 2, capped at 60%. This is an assumption: the census gives no urban/rural split of English speakers.
- **Metro skew per screen:**
  - If the property publishes its metro share, the skew is solved to match it. JioHotstar's CTV is 61% in the top 8 metros.
  - Otherwise CTV uses the odds ratio of two benchmarks: 41% of the CTV audience lives in 1M+ cities (Ormax 2025) against 23% of internet users (ICUBE 2024), which gives k = 2.33.
  - Phone and web keep k = 1.
- A property's place shares follow its language mix.

### Gender

- **Base:** the environment benchmark, weighted by MAU across the property's screens. The male share is 59% for OTT and 61% for CTV (Ormax 2025), and 53% for app and web (ICUBE 2024).
- **Tilts:** the base is shifted on the log-odds scale by the primary category (for example Sports +1.0, Finance +0.7, Lifestyle −0.5). It also takes a quarter of the average secondary-category shift and half of the average affinity shift.
- **Evidence:** the result is averaged 50/50 (log-odds) with any published split for the property, such as reseller splits for Moneycontrol, Cricbuzz, Eenadu, Live Hindustan and ZEE5.
- **Unknown share** by environment: OTT 5%, App 10%, Web 15%, CTV 20%. These cover logged-out web and shared TV screens; the figures are an assumption.

### Age

- **Base:** phone and web start from the Facebook India age mix (November 2026). CTV averages it with the adult population, because a TV is a household screen.
- **Adjustments:** category and affinity multipliers on the log scale, with the same weights as gender.
- **Evidence:** the result is averaged 50/50 with any published age split, converted to the brief's bands assuming an even spread within each published band.
- **Under-18s.** The bands cover adults. Where a property publishes an under-18 share, or serves school students (LearnCBSE), that share is removed from reach when an age filter is on, and the age card says so.

### Household income (monthly)

1. **Start** from PRICE ICE 360's household-income classes. The 2020-21 shares are moved halfway to PRICE's 2030-31 projection, which gives 2025-26.
2. **Restate the class thresholds** in 2025-26 rupees with RBI CPI inflation for 2021-22 to 2025-26 (a factor of 1.267).
3. **Spread each class** over the brief's monthly bands with a Pareto curve (α = 1.5).

   India as a whole comes out at:

   | Band | Share |
   |---|---|
   | Premium | 20.6% |
   | Upper-Middle | 18.3% |
   | Middle | 15.7% |
   | Lower-Middle | 27.1% |
   | Value | 18.3% |
4. **Tilt each place** toward richer bands if it is a metro, or if it has more internet subscriptions per person than India. The tilt is centred, so India as a whole keeps the PRICE mix.
5. **Add a property tilt** for its English share, a Finance focus and affluent affinities.
   - No extra tilt is added for TV screens: their metro skew alone already puts a TV-only property at the CTV benchmark of 44% NCCS A.
   - The property's mix then follows where its users live, and is computed separately for metro and non-metro users.

Always Low confidence.

## Reach

```
reach = MAU × Σ(language shares) × Σ(place shares) × income share (per place) × gender share × age share
```

- **MAU** is the largest MAU among the property's surfaces that pass the screen filters. Screens are not added together.
- **Values inside one filter add** (OR); different filters multiply (AND).
  - Gender, age and language are assumed independent.
  - Income is applied separately for metro and non-metro users.
- **Bounds.** With no filters, reach equals MAU. A live property's reach is at least 1, and small values show as "<1K".
- **Target %** = reach ÷ MAU, the share of the property's users inside the filters. The index compares it with the average across matches.
- **Combined reach** across rows is a sum, labelled "may overlap". For a shortlist, **unique people** are shown as exact bounds: at least the largest single reach, at most the sum. A point estimate would need a measured universe and overlap data, which no public source gives for these properties.
- **Impressions** = budget ÷ CPM × 1,000, at the effective rate-card CPM and at the estimated floor. Impressions are kept apart from people.

## Validation

- **Invariants.** The build script and the invariant tests stop the build on any broken rule. The list is in [ARCHITECTURE.md](ARCHITECTURE.md#data-pipeline).
- **Blind audit of the factual fields.** An independent agent re-coded a sample of properties from primary sources (store listings, official sites, company releases), recording every page it opened.
  - **Sample:** the first 12 of 26 properties ranked by SHA-256 of `<id>|audit-20261218` (14 CSV rows): a fixed seed, not a choice.
  - **Blind:** the auditor saw only the CSV names and the field definitions, never this dataset.
  - **Frozen comparison:** agreement is an exact match against the first-pass coding, frozen in `data/audit/pipeline-snapshot.v1.json` before any fix, so later fixes cannot raise it. 5 judgments the auditor could not verify are left out.

  | Field | Agree | n |
  |---|---|---|
  | Environment (per CSV row) | 14 | 14 |
  | Platforms (per CSV row) | 12 | 14 |
  | Media types (per CSV row) | 10 | 13 |
  | Languages | 6 | 9 |
  | Primary category | 12 | 12 |
  | Footprint | 9 | 11 |
  | India relevance | 7 | 12 |
  | **All fields** | **70** | **85 (82.4%)** |

  - **Every disagreement has a written resolution** in `data/audit/resolutions.v1.json`, shown on the Data quality page: 8 fixed, 1 partly fixed, 6 kept with the reason. The build fails if one is missing.
  - **Two rules came out of it:** Foreign-focused wins when "Global, available in India" also fits, and video embedded from YouTube does not count.
  - **Weakest fields:** India relevance (7 of 12), where the boundaries between verdicts are the hardest judgment, and languages (6 of 9), where two small regional slices and one foreign app's English line-up were missed.
- **Benchmark checks (15).** These are leave-one-out checks: the model is run without a property's own figure, then compared with it.

  | Verdict | Checks |
  |---|---|
  | Consistent | 7 |
  | Close | 3 |
  | Diverge | 5 |

  The divergences are shown, not hidden:
  - ZEE5's Hindi share before its company anchor (65.6% against 50%).
  - DramaBox male share (54% against an unsourced 70%).
  - Eenadu male share (67% against a reseller's 80%).
  - Cricbuzz aged 18–34 (78% against 64%).
  - Moneycontrol Premium income (43% against an undefined reseller "high" of 16%).

  Where a company or reseller figure exists, it is blended in or used as an anchor. The checks show how far the generic model is from a real platform without one.
- **Sensitivity (8 runs).** Each run changes one assumption and reports how many of the test brief's top 5 stay in the top 5:
  - Doubling or halving the language depth weights: 5/5.
  - Changing the metro English multiplier to 1.5 or 2.5: 5/5.
  - Doubling the unknown-gender shares: 5/5.
  - Removing the TV metro skew: 4/5.
  - Removing the category and affinity gender tilts: 4/5.
  - Setting floors at 90% of CPM: 4/5.
- **Property-based tests.** 400 random filter sets are checked against a naive oracle: OR widens, AND narrows, reach stays within bounds, and results are deterministic.

## Limitations

- **Audience splits are modelled, not measured.** Each is labelled with its confidence and its inputs.
- **14 of 30 MAU figures could not be checked** against a public source. They are kept as given, with Medium confidence.
- **Some sources could not be used.**
  - A few owner sites block automated access. Those facts rely on app-store listings or press coverage, at Medium confidence.
  - Paywalled reports were not used.
- **Floors are a policy.** A seller-confirmed floor would replace them directly.
- **The audit is small:** 12 of 26 properties, one auditor (an AI agent), and exact matches only. A second, human auditor on the other 14 properties would be the next step.
- **The independence assumption** (gender × age × language) will over- or under-state some niches. Panel data would fix it per field without changing the UI.
