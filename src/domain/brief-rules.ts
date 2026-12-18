// "Paste a brief, get filters", rule-based. Deterministic, instant and offline: the AI route only
// fills filters these rules left empty. Pasted text is data: it is matched against fixed patterns
// and can never run code or change anything except the filter draft.
import { AGE_BANDS, CATEGORIES, METROS, STATES } from "./enums";
import type { Affinity, AgeBand, Category, Environment, IncomeBand, Language, MediaType, Metro, Platform, State } from "./enums";
import { emptyFilters, type FilterKey, type Filters } from "./filters";

export interface BriefChip {
  key: FilterKey;
  label: string;
  /** The words in the brief that produced this chip. */
  source: string;
  /** Set when the words were vague and a default reading was chosen. */
  flag?: string;
  origin: "rules" | "ai";
}

export interface BriefParse {
  filters: Filters;
  chips: BriefChip[];
  /** Things we recognised but could not map onto the filter lists. */
  notes: string[];
}

export const MAX_BRIEF_CHARS = 2000;

type Apply = (ctx: Ctx, m: RegExpExecArray) => void;
interface Rule {
  re: RegExp;
  apply: Apply;
}

class Ctx {
  f: Filters = emptyFilters();
  chips: BriefChip[] = [];
  notes: string[] = [];
  add<K extends keyof Filters>(key: K, values: Filters[K] extends readonly (infer V)[] ? readonly V[] : never) {
    const cur = this.f[key] as unknown as unknown[];
    for (const v of values) if (!cur.includes(v)) cur.push(v);
  }
  chip(key: FilterKey, label: string, source: string, flag?: string) {
    this.chips.push({ key, label, source: source.trim(), flag, origin: "rules" });
  }
}

const w = (s: string) => new RegExp(`\\b(?:${s})\\b`, "gi");

const LANG_PATTERNS: [Language, string][] = [
  ["Hindi", "hindi"],
  ["English", "english"],
  ["Tamil", "tamil"],
  ["Telugu", "telugu"],
  ["Kannada", "kannada"],
  ["Malayalam", "malayalam"],
  ["Bengali", "bengali|bangla"],
  ["Marathi", "marathi"],
  ["Gujarati", "gujarati"],
  ["Punjabi", "punjabi"],
  ["Odia", "odia|oriya"],
];
const REGIONAL_LANGUAGES: Language[] = ["Tamil", "Telugu", "Kannada", "Malayalam", "Bengali", "Marathi", "Gujarati", "Punjabi", "Odia"];

const METRO_PATTERNS: [Metro, string][] = [
  ["Mumbai", "mumbai|bombay"],
  ["Delhi", "delhi(?:\\s*ncr)?|new delhi|ncr"],
  ["Bengaluru", "bengaluru|bangalore"],
  ["Hyderabad", "hyderabad"],
  ["Chennai", "chennai|madras"],
  ["Pune", "pune"],
  ["Kolkata", "kolkata|calcutta"],
  ["Ahmedabad", "ahmedabad"],
];

const STATE_VARIANTS: Partial<Record<State, string>> = {
  "Andhra Pradesh": "andhra pradesh|andhra",
  Odisha: "odisha|orissa",
  "West Bengal": "west bengal|bengal",
  "Jammu and Kashmir": "jammu and kashmir|jammu & kashmir|kashmir",
  "Himachal Pradesh": "himachal pradesh|himachal",
  "Tamil Nadu": "tamil nadu|tamilnadu",
};

const AFFINITY_PATTERNS: [Affinity, string, string?][] = [
  ["Cricket fans", "cricket fans?|cricket lovers?|cricket enthusiasts?"],
  ["Sports fans", "sports fans?|sports lovers?|sports enthusiasts?"],
  ["Movie buffs", "movie buffs?|movie lovers?|film buffs?|cinephiles?|movie fans?|film lovers?"],
  ["Drama & serial viewers", "drama (?:viewers|fans|lovers)|serial viewers|daily soaps?|tv serials?|soap viewers"],
  ["News followers", "news followers|news readers|news junkies|news consumers"],
  ["Business & finance followers", "investors|traders|business (?:readers|followers|decision makers)|finance followers"],
  ["Students & exam aspirants", "students?|exam aspirants?|aspirants|exam takers"],
  ["Young parents", "young parents|new parents|parents"],
  ["Young professionals", "young professionals|working professionals|professionals|office goers"],
  ["Tech & gadget enthusiasts", "tech enthusiasts?|gadget (?:lovers|enthusiasts?|buyers)|techies|tech-savvy|tech savvy"],
  ["Auto intenders", "auto intenders?|car buyers?|car intenders?|bike buyers?|two-wheeler buyers?|auto buyers?"],
  ["Music lovers", "music lovers?|music fans?|music listeners"],
];

const CATEGORY_PATTERNS: [Category, string][] = [
  ["Sports", "sports?|cricket|football|kabaddi"],
  ["News", "news"],
  ["Kids", "kids|children|child"],
  ["Entertainment", "entertainment|movies|films|web series|shows"],
  ["Music", "music"],
  ["Regional", "regional content|regional"],
  ["Finance", "finance|financial|business news|stock market|personal finance"],
  ["Lifestyle", "lifestyle|fashion|beauty|food|travel"],
  ["Gaming", "gaming|games|gamers"],
  ["Education", "education|edtech|learning|exam prep"],
  ["Shopping", "shopping|e-?commerce|shoppers"],
  ["Utilities", "utilities|utility"],
];

function ageBandsFor(lo: number, hi: number): AgeBand[] {
  const bounds: [AgeBand, number, number][] = [
    ["18-24", 18, 24],
    ["25-34", 25, 34],
    ["35-44", 35, 44],
    ["45-54", 45, 54],
    ["55+", 55, 200],
  ];
  return bounds.filter(([, a, b]) => lo <= b && hi >= a).map(([band]) => band);
}

const bandLabel = (bands: readonly AgeBand[]) => bands.map((b) => b.replace("-", "–")).join(", ");

function priceNumber(s: string, unit?: string): number {
  let v = Number(s.replace(/,/g, ""));
  if (unit && /^k$/i.test(unit)) v *= 1000;
  return v;
}

// Order matters: longer, more specific phrases first. Matched text is blanked out so it can't match twice.
const RULES: Rule[] = [
  // Premium video: the brief's phrase. Video on OTT, CTV and app; web video excluded.
  {
    re: w("premium video|premium ott|premium streaming"),
    apply: (c, m) => {
      c.add("mediaTypes", ["Video"]);
      c.add("environments", ["App", "OTT", "CTV"]);
      c.chip("mediaTypes", "Media type: Video", m[0]);
      c.chip("environments", "Environment: App, OTT, CTV", m[0], "“Premium video” read as video on OTT, CTV and app screens; web video left out.");
    },
  },
  // Price range: between ₹100 and ₹200 (CPM).
  {
    re: /\b(?:between|from)\s*(?:₹|rs\.?|inr)\s*(\d[\d,]*)\s*(?:and|to|-|–)\s*(?:₹|rs\.?|inr)?\s*(\d[\d,]*)(?:\s*(?:cpm|floor))?/gi,
    apply: (c, m) => {
      const a = priceNumber(m[1]!);
      const b = priceNumber(m[2]!);
      c.f.priceMin = Math.min(a, b);
      c.f.priceMax = Math.max(a, b);
      c.chip("price", `Floor CPM: ₹${c.f.priceMin}–₹${c.f.priceMax}`, m[0], "A CPM range is read as floor CPM; switch the basis to rate card in the price filter if you meant that.");
    },
  },
  // Price ceiling: under ₹250 CPM, below Rs 200, CPM ≤ 300, max CPM 250.
  {
    re: /(?:\b(?:under|below|less than|up to|upto|within|max(?:imum)?|cheaper than|not more than)\s*|[<≤]=?\s*)(?:a\s+)?(?:(?:₹|rs\.?\s*|inr\s*)(\d[\d,]*)|(\d[\d,]*)(?=\s*(?:cpm|₹|rs|inr|floor|rate)))(?:\s*(?:cpm|floor(?:\s*cpm)?|rate[- ]card(?:\s*cpm)?))?/gi,
    apply: (c, m) => {
      const v = priceNumber(m[1] ?? m[2]!);
      const rate = /rate[- ]card/i.test(m[0]);
      c.f.priceMax = v;
      c.f.priceBasis = rate ? "rate" : "floor";
      c.chip(
        "price",
        `${rate ? "Rate-card CPM" : "Floor CPM"}: ≤ ₹${v}`,
        m[0],
        rate ? undefined : `“Under ₹${v} CPM” read as floor CPM ≤ ₹${v}, the lowest price a seller accepts. Switch to rate card in the price filter if you meant the listed CPM.`,
      );
    },
  },
  {
    re: /\bcpm\s*(?:under|below|of|<=?|≤|max(?:imum)?|up to)\s*(?:₹|rs\.?\s*|inr\s*)?(\d[\d,]*)/gi,
    apply: (c, m) => {
      const v = priceNumber(m[1]!);
      c.f.priceMax = v;
      c.f.priceBasis = "floor";
      c.chip("price", `Floor CPM: ≤ ₹${v}`, m[0], `“CPM ${v}” read as floor CPM ≤ ₹${v}.`);
    },
  },
  // Price floor: above ₹100 CPM.
  {
    re: /\b(?:above|over|more than|at least|min(?:imum)?)\s*(?:₹|rs\.?\s*|inr\s*)(\d[\d,]*)(?:\s*cpm)?/gi,
    apply: (c, m) => {
      const v = priceNumber(m[1]!);
      c.f.priceMin = v;
      c.chip("price", `Floor CPM: ≥ ₹${v}`, m[0]);
    },
  },
  // Age ranges: 25–34, 25 to 34, aged 18-24.
  {
    re: /\b(\d{2})\s*(?:-|–|—|to)\s*(\d{2})\b(?!\s*(?:cpm|₹|rs|inr|%|lakh|k\b))/gi,
    apply: (c, m) => {
      const lo = Number(m[1]);
      const hi = Number(m[2]);
      if (lo < 13 || hi > 99 || lo >= hi) return;
      const bands = ageBandsFor(lo, hi);
      c.add("ages", bands);
      const exact = bands.length > 0 && Number(bands[0]!.slice(0, 2)) === lo && (bands.at(-1) === "55+" ? hi >= 55 : Number(bands.at(-1)!.slice(3)) === hi);
      c.chip("ages", `Age: ${bandLabel(bands)}`, m[0], exact ? undefined : `Ages ${lo}–${hi} don't match the fixed bands exactly; every band they touch is selected.`);
    },
  },
  {
    re: /\b(?:aged?\s*)?(\d{2})\s*\+|\b(?:above|over|older than)\s*(\d{2})\b(?!\s*(?:cpm|₹|rs|inr|%))/gi,
    apply: (c, m) => {
      const lo = Number(m[1] ?? m[2]);
      if (lo < 13 || lo > 99) return;
      const bands = ageBandsFor(lo === 18 ? 18 : lo, 200);
      c.add("ages", bands);
      c.chip("ages", `Age: ${bandLabel(bands)}`, m[0], lo === 18 ? undefined : `“${m[0].trim()}” mapped to every band from ${lo} up.`);
    },
  },
  {
    re: w("gen ?z|genz"),
    apply: (c, m) => {
      c.add("ages", ["18-24"]);
      c.chip("ages", "Age: 18–24", m[0], "“Gen Z” read as 18–24 (adults only).");
    },
  },
  {
    re: w("millennials?"),
    apply: (c, m) => {
      c.add("ages", ["25-34", "35-44"]);
      c.chip("ages", "Age: 25–34, 35–44", m[0], "“Millennials” (born 1981–96) are about 30–45 in 2026, so 25–34 and 35–44.");
    },
  },
  {
    re: w("young adults|youth|youngsters"),
    apply: (c, m) => {
      c.add("ages", ["18-24", "25-34"]);
      c.chip("ages", "Age: 18–24, 25–34", m[0], `“${m[0]}” read as 18–34.`);
    },
  },
  {
    re: w("seniors?|senior citizens|elderly|older adults"),
    apply: (c, m) => {
      c.add("ages", ["55+"]);
      c.chip("ages", "Age: 55+", m[0], `“${m[0]}” read as 55+.`);
    },
  },
  // Gender.
  {
    re: w("mothers|moms|mums|new mothers"),
    apply: (c, m) => {
      c.add("genders", ["Female"]);
      c.add("affinities", ["Young parents"]);
      c.chip("genders", "Gender: Female", m[0]);
      c.chip("affinities", "Affinity: Young parents", m[0], "“Mothers” read as women plus the Young parents affinity.");
    },
  },
  {
    re: w("women|woman|female|females|ladies|girls|housewives|homemakers"),
    apply: (c, m) => {
      c.add("genders", ["Female"]);
      c.chip("genders", "Gender: Female", m[0]);
    },
  },
  {
    re: w("men|man|male|males|boys|fathers|dads|gentlemen"),
    apply: (c, m) => {
      c.add("genders", ["Male"]);
      c.chip("genders", "Gender: Male", m[0]);
    },
  },
  // Income.
  {
    re: w("affluent|high[- ]income|rich|wealthy|hni|sec a|nccs a|upper class|well[- ]off|premium (?:audiences?|consumers?|households?)"),
    apply: (c, m) => {
      c.add("incomes", ["Premium", "Upper-Middle"]);
      c.chip("incomes", "Household income: Premium, Upper-Middle", m[0], `“${m[0]}” read as monthly household income of ₹60,000 or more.`);
    },
  },
  {
    re: w("middle[- ]class|middle[- ]income"),
    apply: (c, m) => {
      c.add("incomes", ["Upper-Middle", "Middle", "Lower-Middle"]);
      c.chip("incomes", "Household income: Upper-Middle, Middle, Lower-Middle", m[0], `“${m[0]}” read as ₹15,000–99,999 a month.`);
    },
  },
  {
    re: w("mass(?: market)?|low[- ]income|budget[- ]conscious|value[- ]seekers|bharat"),
    apply: (c, m) => {
      c.add("incomes", ["Lower-Middle", "Value"]);
      c.chip("incomes", "Household income: Lower-Middle, Value", m[0], `“${m[0]}” read as under ₹30,000 a month.`);
    },
  },
  // Geography.
  {
    re: w("top ?8 metros|top eight metros|metros|metro cities|metro|tier[- ]?1(?: cities)?|top cities"),
    apply: (c, m) => {
      c.add("metros", METROS);
      c.chip("geography", "Geography: Top 8 metros", m[0], /^metros?$/i.test(m[0].trim()) ? "“Metros” read as the 8 metros: Mumbai, Delhi, Bengaluru, Hyderabad, Chennai, Pune, Kolkata and Ahmedabad." : undefined);
    },
  },
  {
    re: w("south india|southern india|southern states|south indian states"),
    apply: (c, m) => {
      c.add("states", ["Tamil Nadu", "Kerala", "Karnataka", "Andhra Pradesh", "Telangana"]);
      c.chip("geography", "Geography: Tamil Nadu, Kerala, Karnataka, Andhra Pradesh, Telangana", m[0], "“South India” read as the five southern states.");
    },
  },
  {
    re: w("hindi belt|hindi heartland|hsm markets?|hsm"),
    apply: (c, m) => {
      const hsm: State[] = ["Uttar Pradesh", "Bihar", "Madhya Pradesh", "Rajasthan", "Haryana", "Jharkhand", "Chhattisgarh", "Uttarakhand", "Himachal Pradesh", "Delhi"];
      c.add("states", hsm);
      c.chip("geography", "Geography: Hindi-speaking states", m[0], "“Hindi belt” read as UP, Bihar, MP, Rajasthan, Haryana, Jharkhand, Chhattisgarh, Uttarakhand, Himachal and Delhi.");
    },
  },
  {
    re: w("pan[- ]india|nationwide|national(?:ly)?|all[- ]india"),
    apply: (c, m) => {
      c.f.nationalOnly = true;
      c.chip("geography", "Geography: National footprint only", m[0], `“${m[0]}” read as properties with a national footprint.`);
    },
  },
  ...METRO_PATTERNS.map<Rule>(([metro, pat]) => ({
    re: w(pat),
    apply: (c, m) => {
      c.add("metros", [metro]);
      c.chip("geography", `Geography: ${metro}`, m[0], /ncr/i.test(m[0]) ? "NCR read as the Delhi urban agglomeration (census); Gurugram, Noida, Ghaziabad and Faridabad are outside it." : undefined);
    },
  })),
  ...STATES.filter((s) => s !== "Delhi").map<Rule>((state) => ({
    re: w(STATE_VARIANTS[state] ?? state.toLowerCase().replace(/ /g, "\\s+")),
    apply: (c, m) => {
      c.add("states", [state]);
      c.chip("geography", `Geography: ${state}`, m[0]);
    },
  })),
  // Languages.
  {
    re: w("regional languages?|vernacular|indian languages"),
    apply: (c, m) => {
      c.add("languages", REGIONAL_LANGUAGES);
      c.chip("languages", "Language: 9 regional languages", m[0], `“${m[0]}” read as every listed language except Hindi and English.`);
    },
  },
  ...LANG_PATTERNS.map<Rule>(([lang, pat]) => ({
    re: w(pat),
    apply: (c, m) => {
      c.add("languages", [lang]);
      c.chip("languages", `Language: ${lang}`, m[0]);
    },
  })),
  {
    re: w("bhojpuri|urdu|assamese|konkani|maithili|haryanvi|rajasthani|sanskrit|korean|spanish"),
    apply: (c, m) => {
      c.notes.push(`“${m[0]}” isn't in the language list, so it can't be filtered on. Properties carrying it list it under other languages in their detail view.`);
    },
  },
  // Media and environment.
  {
    re: w("connected tv|ctv|smart tvs?|tv screens?|big screen"),
    apply: (c, m) => {
      c.add("environments", ["CTV"]);
      c.chip("environments", "Environment: CTV", m[0]);
    },
  },
  {
    // "On TV" or "television" in a digital brief most likely means the TV screen; flagged, because
    // broadcast TV is not in this inventory.
    re: w("(?:on|via|through) (?:the )?tv|televisions?|tv sets?"),
    apply: (c, m) => {
      c.add("environments", ["CTV"]);
      c.chip("environments", "Environment: CTV", m[0], `“${m[0].trim()}” read as connected-TV screens; broadcast TV isn't in this inventory.`);
    },
  },
  {
    re: w("ott|streaming apps?|streaming"),
    apply: (c, m) => {
      c.add("environments", ["OTT"]);
      c.chip("environments", "Environment: OTT", m[0]);
    },
  },
  {
    re: w("in-app|mobile apps?|apps"),
    apply: (c, m) => {
      c.add("environments", ["App"]);
      c.chip("environments", "Environment: App", m[0]);
    },
  },
  {
    re: w("websites?|mobile web|mweb|web/mweb|web|news sites|sites"),
    apply: (c, m) => {
      c.add("environments", ["Web/mWeb"]);
      c.chip("environments", "Environment: Web/mWeb", m[0]);
    },
  },
  {
    re: w("videos?|pre-?roll|in-?stream|olv|online video"),
    apply: (c, m) => {
      c.add("mediaTypes", ["Video"]);
      c.chip("mediaTypes", "Media type: Video", m[0]);
    },
  },
  {
    re: w("display|banners?|native ads?|static"),
    apply: (c, m) => {
      c.add("mediaTypes", ["Display"]);
      c.chip("mediaTypes", "Media type: Display", m[0]);
    },
  },
  // Platforms.
  {
    re: w("android"),
    apply: (c, m) => {
      c.add("platforms", ["Android"] as Platform[]);
      c.chip("platforms", "Platform: Android", m[0]);
    },
  },
  {
    re: w("ios|iphones?|ipads?|apple users"),
    apply: (c, m) => {
      c.add("platforms", ["iOS"] as Platform[]);
      c.chip("platforms", "Platform: iOS", m[0]);
    },
  },
  {
    re: w("desktop|laptop"),
    apply: (c, m) => {
      c.add("platforms", ["Web"] as Platform[]);
      c.chip("platforms", "Platform: Web", m[0]);
    },
  },
  // Affinities before categories, so "cricket fans" isn't read as the Sports category.
  ...AFFINITY_PATTERNS.map<Rule>(([aff, pat]) => ({
    re: w(pat),
    apply: (c, m) => {
      c.add("affinities", [aff]);
      c.chip("affinities", `Affinity: ${aff}`, m[0]);
    },
  })),
  ...CATEGORY_PATTERNS.map<Rule>(([cat, pat]) => ({
    re: w(pat),
    apply: (c, m) => {
      c.add("categories", [cat]);
      const flag = /cricket|football|kabaddi/i.test(m[0])
        ? `“${m[0]}” read as the Sports category; add the Cricket fans affinity for a tighter fit.`
        : /movies|films|shows|web series/i.test(m[0])
          ? `“${m[0]}” read as the Entertainment category.`
          : undefined;
      c.chip("categories", `Category: ${cat}`, m[0], flag);
    },
  })),
];

const ORDER = {
  platforms: ["Android", "iOS", "Web", "CTV/Smart TV"],
  mediaTypes: ["Display", "Video"],
  environments: ["App", "OTT", "CTV", "Web/mWeb"],
  ages: AGE_BANDS,
  categories: CATEGORIES,
  metros: METROS,
  states: STATES,
} as const;

function canonicalOrder(f: Filters): Filters {
  const sortBy = <T extends string>(values: T[], order: readonly string[]) =>
    [...values].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return {
    ...f,
    platforms: sortBy<Platform>(f.platforms, ORDER.platforms),
    mediaTypes: sortBy<MediaType>(f.mediaTypes, ORDER.mediaTypes),
    environments: sortBy<Environment>(f.environments, ORDER.environments),
    ages: sortBy<AgeBand>(f.ages, ORDER.ages),
    categories: sortBy<Category>(f.categories, ORDER.categories),
    metros: sortBy<Metro>(f.metros, ORDER.metros),
    states: sortBy<State>(f.states, ORDER.states),
    languages: sortBy<Language>(f.languages, LANG_PATTERNS.map(([l]) => l)),
    incomes: sortBy<IncomeBand>(f.incomes, ["Premium", "Upper-Middle", "Middle", "Lower-Middle", "Value"]),
  };
}

/** Parse a planner's brief into a filter draft plus chips that show what each phrase became. */
export function parseBrief(input: string): BriefParse {
  const ctx = new Ctx();
  let text = input.slice(0, MAX_BRIEF_CHARS).replace(/[‒-―]/g, "–");
  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    const hits: RegExpExecArray[] = [];
    while ((m = rule.re.exec(text)) !== null) {
      hits.push(m);
      if (m[0].length === 0) rule.re.lastIndex++;
    }
    for (const hit of hits) {
      rule.apply(ctx, hit);
      text = text.slice(0, hit.index) + " ".repeat(hit[0].length) + text.slice(hit.index + hit[0].length);
    }
  }
  // Merge duplicate chips (the same label from several phrases).
  const seen = new Map<string, BriefChip>();
  for (const chip of ctx.chips) {
    const prev = seen.get(chip.label);
    if (prev) {
      if (!prev.source.toLowerCase().includes(chip.source.toLowerCase())) prev.source += `, ${chip.source}`;
      prev.flag ??= chip.flag;
    } else seen.set(chip.label, { ...chip });
  }
  return { filters: canonicalOrder(ctx.f), chips: [...seen.values()], notes: ctx.notes };
}
