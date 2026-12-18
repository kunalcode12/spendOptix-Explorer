// Canonical value lists. Every field in the dataset, every filter option, the AI route and the
// exports use these lists, so a value outside them fails validation at build time.

export const PLATFORMS = ["Android", "iOS", "Web", "CTV/Smart TV"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const MEDIA_TYPES = ["Display", "Video"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export const ENVIRONMENTS = ["App", "OTT", "CTV", "Web/mWeb"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export const CATEGORIES = [
  "Entertainment",
  "News",
  "Sports",
  "Kids",
  "Music",
  "Regional",
  "Finance",
  "Lifestyle",
  "Gaming",
  "Education",
  "Shopping",
  "Utilities",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const LANGUAGES = [
  "Hindi",
  "English",
  "Tamil",
  "Telugu",
  "Kannada",
  "Malayalam",
  "Bengali",
  "Marathi",
  "Gujarati",
  "Punjabi",
  "Odia",
] as const;
export type Language = (typeof LANGUAGES)[number];

export const GENDERS = ["Male", "Female", "Unknown"] as const;
export type Gender = (typeof GENDERS)[number];

export const AGE_BANDS = ["18-24", "25-34", "35-44", "45-54", "55+"] as const;
export type AgeBand = (typeof AGE_BANDS)[number];
export const AGE_LABELS: Record<AgeBand, string> = {
  "18-24": "18–24",
  "25-34": "25–34",
  "35-44": "35–44",
  "45-54": "45–54",
  "55+": "55+",
};

export const INCOME_BANDS = ["Premium", "Upper-Middle", "Middle", "Lower-Middle", "Value"] as const;
export type IncomeBand = (typeof INCOME_BANDS)[number];
/** Monthly household income, Indian digit grouping, exactly as the brief defines the bands. */
export const INCOME_RANGES: Record<IncomeBand, string> = {
  Premium: "₹1,00,000+",
  "Upper-Middle": "₹60,000–99,999",
  Middle: "₹30,000–59,999",
  "Lower-Middle": "₹15,000–29,999",
  Value: "Under ₹15,000",
};

export const AFFINITIES = [
  "Cricket fans",
  "Sports fans",
  "Movie buffs",
  "Drama & serial viewers",
  "News followers",
  "Business & finance followers",
  "Students & exam aspirants",
  "Young parents",
  "Young professionals",
  "Tech & gadget enthusiasts",
  "Auto intenders",
  "Music lovers",
] as const;
export type Affinity = (typeof AFFINITIES)[number];

export const METROS = ["Mumbai", "Delhi", "Bengaluru", "Hyderabad", "Chennai", "Pune", "Kolkata", "Ahmedabad"] as const;
export type Metro = (typeof METROS)[number];

export const STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
] as const;
export type State = (typeof STATES)[number];

/** Which state each metro sits in (metros are census urban agglomerations). */
export const METRO_STATE: Record<Metro, State> = {
  Mumbai: "Maharashtra",
  Delhi: "Delhi",
  Bengaluru: "Karnataka",
  Hyderabad: "Telangana",
  Chennai: "Tamil Nadu",
  Pune: "Maharashtra",
  Kolkata: "West Bengal",
  Ahmedabad: "Gujarat",
};

export const CONFIDENCE_LEVELS = ["High", "Medium", "Low"] as const;
export type Confidence = (typeof CONFIDENCE_LEVELS)[number];

export const STATUSES = ["known", "estimated"] as const;
export type Status = (typeof STATUSES)[number];

export const INDIA_RELEVANCE = [
  "Indian",
  "Global, localised for India",
  "Global, available in India",
  "Foreign-focused",
  "India presence not verified",
] as const;
export type IndiaRelevance = (typeof INDIA_RELEVANCE)[number];
/** Hidden from results unless the user asks to see them; still counted in the "n hidden" chip. */
export const HIDDEN_RELEVANCE: readonly IndiaRelevance[] = ["Foreign-focused", "India presence not verified"];

export const MAU_VERDICTS = ["corroborated", "plausible", "unverifiable", "questioned", "contradicted"] as const;
export type MauVerdict = (typeof MAU_VERDICTS)[number];

export const CSV_TYPES = ["OTT", "CTV", "App", "Web"] as const;
export type CsvType = (typeof CSV_TYPES)[number];

/** core = a main language of the property; full = a dedicated catalogue, section or channel; partial = a thin dubbed or translated slice. */
export const LANGUAGE_DEPTHS = ["core", "full", "partial"] as const;
export type LanguageDepth = (typeof LANGUAGE_DEPTHS)[number];

/** Users whose main content language is an Indian language outside the canonical 11 (Bhojpuri, Urdu …). */
export const OTHER_LANGUAGE = "Other" as const;
/** Users of a property with no verified Indian language: spread like all internet users; never matches a language filter. */
export const UNKNOWN_LANGUAGE = "Unknown" as const;
export const LANGUAGE_KEYS = [...LANGUAGES, OTHER_LANGUAGE, UNKNOWN_LANGUAGE] as const;
export type LanguageKey = (typeof LANGUAGE_KEYS)[number];

/**
 * Geography atoms: the 8 metros (census urban agglomerations) and, for every state or union
 * territory, the rest of that state outside those metros. Every place filter is a set of atoms,
 * so picking "Maharashtra" and "Mumbai" together never counts Mumbai twice.
 */
export type AtomId = `m:${Metro}` | `s:${State}`;
export const ATOMS: readonly AtomId[] = [
  ...METROS.map((m) => `m:${m}` as const),
  ...STATES.map((s) => `s:${s}` as const),
];
export const ATOM_INDEX: ReadonlyMap<AtomId, number> = new Map(ATOMS.map((a, i) => [a, i]));
export const METRO_ATOM_INDICES: readonly number[] = METROS.map((_, i) => i);

export const SURFACE_FILTER_KEYS = ["platforms", "mediaTypes", "environments", "price"] as const;
