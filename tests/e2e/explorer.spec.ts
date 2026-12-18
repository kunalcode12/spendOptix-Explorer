// End-to-end checks of the brief's seven UI rules, the test-brief path and the extras, in a real
// browser against the production build. The AI routes are mocked so runs are offline and repeatable.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const summary = (page: Page) => page.getByTestId("summary");
const cards = (page: Page) => page.getByTestId("results-cards").getByTestId("result-card");
const rows = (page: Page) => page.getByTestId("results-table").getByTestId("result-row");
const modal = (page: Page) => page.getByTestId("drawer");

async function matchCount(page: Page): Promise<number> {
  const text = (await summary(page).textContent()) ?? "";
  const m = /([\d,]+) propert(?:y|ies) match/.exec(text);
  if (!m) throw new Error(`no count in "${text}"`);
  return Number(m[1]!.replace(/,/g, ""));
}

async function shortlistFirstTwo(page: Page): Promise<string[]> {
  const ids: string[] = [];
  for (const i of [0, 1]) {
    const card = cards(page).nth(i);
    ids.push((await card.getAttribute("data-property"))!);
    const plus = card.getByRole("button", { name: /^Shortlist / });
    await plus.click();
    await expect(plus).toHaveAttribute("aria-pressed", "true");
  }
  await expect(page.getByText("2 shortlisted")).toBeVisible();
  return ids;
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/brief", (route) => route.fulfill({ json: { ok: false, reason: "not-configured" } }));
  await page.route("**/api/analyze", (route) => route.fulfill({ json: { ok: false, reason: "not-configured" } }));
});

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("test brief: one click gives ranked cards, a true count and why-lines (rule 4, test brief)", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("test-brief").click();
    await expect(page.getByText("Changes not applied yet")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Test brief" })).toBeVisible();
    const n = await matchCount(page);
    expect(n).toBeGreaterThanOrEqual(5);
    await expect(cards(page)).toHaveCount(n);
    await expect(cards(page).first()).toHaveAttribute("data-property", "jiohotstar");
    await expect(page.getByText("Why it's in the plan:").first()).toBeVisible();
    await expect(summary(page)).toContainText("Avg CPM ₹");
    await expect(summary(page)).toContainText("(may overlap)");
    await expect(page).toHaveURL(/g=Female/);
    // Shared links reopen the same view.
    await page.reload();
    expect(await matchCount(page)).toBe(n);
    await expect(cards(page).first()).toHaveAttribute("data-property", "jiohotstar");
  });

  test("rule 1: OR inside a filter, AND across filters", async ({ page }) => {
    await page.goto("/?lang=Tamil");
    const tamil = await matchCount(page);
    await page.goto("/?lang=Tamil,Telugu");
    const either = await matchCount(page);
    await page.goto("/?lang=Tamil,Telugu&env=CTV");
    const narrowed = await matchCount(page);
    expect(either).toBeGreaterThanOrEqual(tamil);
    expect(narrowed).toBeLessThanOrEqual(either);
    await page.goto("/?lang=Tamil");
    await expect(page.locator('[data-property="jiohotstar"]')).toBeVisible();
  });

  test("rules 2 and 3: drafts apply only on Apply, and filters never reset", async ({ page }) => {
    await page.goto("/");
    const all = await matchCount(page);
    await page.getByRole("button", { name: /^Language/ }).click();
    await page.getByRole("checkbox", { name: "Tamil" }).check();
    await page.keyboard.press("Escape");
    await expect(page.getByText("Changes not applied yet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove Tamil from Language" })).toBeVisible();
    expect(await matchCount(page)).toBe(all);
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    const tamil = await matchCount(page);
    expect(tamil).toBeLessThan(all);
    await expect(page.getByRole("button", { name: /Language: Tamil/ })).toBeVisible();

    await page.getByRole("button", { name: /^Environment/ }).click();
    const options = page.getByRole("checkbox");
    for (const name of ["App", "OTT", "CTV", "Web/mWeb"]) await expect(page.getByRole("checkbox", { name })).toBeEnabled();
    expect(await options.count()).toBeGreaterThanOrEqual(4);
    await page.getByRole("checkbox", { name: "CTV" }).check();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Apply", exact: true }).click();
    await expect(page.getByRole("button", { name: /Language: Tamil/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Environment: CTV/ })).toBeVisible();

    await page.getByRole("button", { name: "Clear all", exact: true }).click();
    expect(await matchCount(page)).toBe(all);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByRole("button", { name: /Language: Tamil/ })).toBeVisible();
  });

  test("rule 5: every numeric column sorts both ways", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Table view" }).click();
    await expect(page.getByRole("button", { name: "Table view" })).toHaveAttribute("aria-pressed", "true");
    await expect(rows(page).first()).toBeVisible();
    for (const [header, attr] of [
      [/^CPM/, "data-cpm"],
      [/^Floor/, "data-floor"],
      [/^Reach \(MAU\)/, "data-reach"],
      [/^Target %/, "data-target"],
    ] as const) {
      const button = page.getByRole("columnheader", { name: header }).getByRole("button");
      await button.click();
      let values = await rows(page).evaluateAll((els, a) => els.map((e) => Number(e.getAttribute(a))), attr);
      const firstDir = values[0]! <= values[values.length - 1]! ? 1 : -1;
      for (let i = 1; i < values.length; i++) expect(firstDir * (values[i]! - values[i - 1]!)).toBeGreaterThanOrEqual(0);
      await button.click();
      values = await rows(page).evaluateAll((els, a) => els.map((e) => Number(e.getAttribute(a))), attr);
      for (let i = 1; i < values.length; i++) expect(-firstDir * (values[i]! - values[i - 1]!)).toBeGreaterThanOrEqual(0);
    }
    // The cards sort the same way, from the sort menu; audience shares sort too.
    await page.getByRole("button", { name: "Grid view" }).click();
    await page.getByLabel("Sort", { exact: true }).selectOption("cpm");
    const cpms = await cards(page).evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-cpm"))));
    for (let i = 1; i < cpms.length; i++) expect(cpms[i]!).toBeLessThanOrEqual(cpms[i - 1]!);
    await page.getByLabel("Sort", { exact: true }).selectOption("gender:Female");
    await expect(page).toHaveURL(/sort=gender%3AFemale|sort=gender:Female/);
  });

  test("rule 6: the empty state names the filter to loosen, and one click recovers", async ({ page }) => {
    await page.goto("/?lang=Odia&env=CTV&pmax=100");
    const empty = page.getByTestId("empty-state");
    await expect(empty).toBeVisible();
    await expect(empty).toContainText(/Remove (Language|Environment|Floor CPM)|Raise the floor ceiling/);
    await empty.getByRole("button").first().click();
    await expect(cards(page).first()).toBeVisible();
  });

  test("rule 7: the detail view shows every field with method and confidence", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("test-brief").click();
    await cards(page).first().getByRole("button", { name: "JioHotstar", exact: true }).click();
    const dialog = modal(page);
    await expect(dialog).toBeVisible();
    await expect(page.getByRole("dialog", { name: /JioHotstar/ })).toBeVisible();
    for (const text of ["Reach in current filters", "Max reach (India, MAU)", "How the reach is built", "Gender", "Age", "Household income (monthly)", "Affinities", "How estimated", "Screens (CSV rows)"]) {
      await expect(dialog.getByText(text, { exact: true }).first()).toBeVisible();
    }
    await expect(dialog.getByText("Known", { exact: true }).first()).toBeVisible();
    await expect(dialog.getByText("Estimated", { exact: true }).first()).toBeVisible();
    await expect(dialog.getByText("₹1,00,000+")).toBeVisible();
    await expect(page).toHaveURL(/p=jiohotstar/);
    // The section menu scrolls the content only: the header and its Close button stay in view.
    await dialog.getByRole("navigation", { name: "Sections", exact: true }).getByRole("button", { name: "Sources", exact: true }).click();
    await expect(dialog.getByRole("button", { name: "Close details" })).toBeInViewport();
    expect(await dialog.evaluate((d) => d.scrollTop)).toBe(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(page).not.toHaveURL(/p=jiohotstar/);

    // A click anywhere on a card opens it too; the + button only shortlists.
    const second = cards(page).nth(1);
    const id = await second.getAttribute("data-property");
    await second.getByRole("button", { name: /^Shortlist / }).click();
    await expect(dialog).toHaveCount(0);
    await second.getByTestId("card-reach").click();
    await expect(dialog).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`p=${id}`));
  });

  test("hidden foreign-focused properties are one click away", async ({ page }) => {
    await page.goto("/");
    const before = await matchCount(page);
    await page.getByRole("button", { name: /hidden: foreign-focused/ }).click();
    expect(await matchCount(page)).toBeGreaterThan(before);
    await expect(page.getByText("Foreign-focused").first()).toBeVisible();
  });

  test("paste a brief: rules read the test sentence, chips are editable, apply matches the preset", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("test-brief").click();
    const preset = await matchCount(page);
    await page.getByRole("button", { name: "Clear all", exact: true }).click();
    await page.getByRole("button", { name: "Paste a brief" }).click();
    const dialog = page.getByTestId("brief-dialog");
    await dialog.getByRole("button", { name: "Use the test brief" }).click();
    await expect(dialog.getByText("Generating")).toBeVisible();
    const result = dialog.getByTestId("brief-result");
    await expect(result.getByText("Gender: Female").first()).toBeVisible();
    await expect(result.getByText("Geography: Top 8 metros").first()).toBeVisible();
    await expect(result).toContainText("rules only");
    await expect(result.getByText(/Premium video/).first()).toBeVisible();
    await dialog.getByTestId("brief-apply").click();
    expect(await matchCount(page)).toBe(preset);
  });

  test("paste a brief: AI values fill gaps only and are marked", async ({ page }) => {
    await page.unroute("**/api/brief");
    await page.route("**/api/brief", (route) =>
      route.fulfill({
        json: {
          ok: true,
          model: "mock",
          answer: {
            platforms: [],
            mediaTypes: [],
            environments: [],
            metros: ["Mumbai"],
            states: [],
            nationalOnly: false,
            categories: ["Sports"],
            languages: [],
            affinities: [],
            genders: [],
            ages: [],
            incomes: [],
            readings: [{ phrase: "match day", reading: "Sports category" }],
          },
        },
      }),
    );
    await page.goto("/");
    await page.getByRole("button", { name: "Paste a brief" }).click();
    const dialog = page.getByTestId("brief-dialog");
    await dialog.getByTestId("brief-text").fill("Hindi viewers in Delhi on match day");
    await dialog.getByRole("button", { name: /Interpret/ }).click();
    const result = dialog.getByTestId("brief-result");
    await expect(result.getByText("Content category: Sports")).toBeVisible();
    await expect(result.getByTestId("ai-mark")).toHaveCount(1);
    await expect(result.getByText("Geography: Mumbai")).toHaveCount(0);
    await expect(result.getByText("Geography: Delhi").first()).toBeVisible();
  });

  test("the brief bar sends a typed brief straight to the reader", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("Describe the audience you want to reach").fill("Tamil and Telugu viewers on CTV");
    await page.getByLabel("Describe the audience you want to reach").press("Enter");
    const dialog = page.getByTestId("brief-dialog");
    await expect(dialog.getByTestId("brief-text")).toHaveValue("Tamil and Telugu viewers on CTV");
    await expect(dialog.getByTestId("brief-result").getByText("Environment: CTV").first()).toBeVisible();
  });

  test("CSV export: UTF-8 with BOM, header and one line per match", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("test-brief").click();
    const n = await matchCount(page);
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Export CSV" }).click()]);
    expect(download.suggestedFilename()).toMatch(/^spendoptix-inventory-\d{4}-\d{2}-\d{2}\.csv$/);
    const chunks: Buffer[] = [];
    for await (const chunk of (await download.createReadStream())!) chunks.push(chunk as Buffer);
    const text = Buffer.concat(chunks).toString("utf8");
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).split("\r\n").filter(Boolean);
    expect(lines[0]).toContain("Reach in filters");
    expect(lines).toHaveLength(n + 1);
  });

  test("shortlist: the + button adds, budget becomes impressions, kept apart from people", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("test-brief").click();
    await shortlistFirstTwo(page);
    await page.getByRole("button", { name: "Open plan" }).click();
    const sheet = page.getByTestId("plan-sheet");
    await sheet.getByLabel("Total budget (₹)").fill("1000000");
    await expect(sheet.getByText("Unique people")).toBeVisible();
    await expect(sheet.getByText(/at rate card/)).toBeVisible();
    await sheet.getByRole("button", { name: "Clear shortlist" }).click();
    await expect(page.getByText("shortlisted")).toHaveCount(0);
  });

  test("analyze my choices: a staged loader, then a labelled read-out", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const sent: { ids?: string[]; state?: string; budget?: number | null; allocation?: string }[] = [];
    await page.unroute("**/api/analyze");
    await page.route("**/api/analyze", (route) => {
      sent.push(route.request().postDataJSON());
      return route.fulfill({
        json: {
          ok: true,
          source: "ai",
          model: "mock-model",
          dropped: 1,
          insights: {
            headline: "Two video properties cover the brief.",
            summary: "A mock summary written from the plan facts.",
            strengths: ["A mock strength."],
            watchouts: ["A mock watch-out."],
            suggestions: [],
          },
        },
      });
    });
    await page.goto("/");
    await page.getByTestId("test-brief").click();
    const ids = await shortlistFirstTwo(page);
    await page.getByRole("button", { name: "Open plan" }).click();
    const insights = page.getByTestId("plan-sheet").getByTestId("plan-insights");

    await insights.getByRole("button", { name: "Analyze my choices" }).click();
    await expect(insights.getByText("Generating")).toBeVisible();
    await expect(insights.getByRole("button", { name: "Analyzing…" })).toBeDisabled();
    await expect(insights.getByText("AI", { exact: true })).toBeVisible();
    await expect(insights).toContainText("mock-model · every number checked against your plan · 1 line with an unknown number dropped");
    await expect(insights).toContainText("Two video properties cover the brief.");
    await expect(insights.getByText("A mock strength.")).toBeVisible();
    await expect(insights.getByText("No changes suggested.")).toBeVisible();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ ids, budget: null, allocation: "equal" });
    expect(sent[0]?.state).toContain("g=Female");

    // A failed service falls back to the templates over the same numbers, and says so.
    await page.unroute("**/api/analyze");
    await page.route("**/api/analyze", (route) => route.fulfill({ status: 500, body: "Internal error" }));
    await insights.getByRole("button", { name: "Analyze again" }).click();
    await expect(insights.getByText("Rules", { exact: true })).toBeVisible();
    await expect(insights).toContainText("The analysis service failed");
    await expect(insights).toContainText("2 properties reach");
    for (const title of ["What works", "Watch out for", "Try next"]) await expect(insights.getByText(title, { exact: true })).toBeVisible();
  });

  test("search: Ctrl+K finds a property despite a typo and opens it", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Control+k");
    const box = page.getByTestId("omnibox");
    await expect(box).toBeVisible();
    await page.keyboard.type("hotsatr");
    await expect(box.getByText("JioHotstar")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(modal(page)).toBeVisible();
  });

  test("theme: light by default even on a dark device; the switch flips it and is remembered", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/");
    const html = page.locator("html");
    await expect(html).toHaveAttribute("data-theme", "light");
    await page.getByRole("button", { name: "Switch between light and dark theme" }).click();
    await expect(html).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(html).toHaveAttribute("data-theme", "dark");
  });

  test("reading pages: the section menu jumps, and the source ledger filters by kind", async ({ page }) => {
    await page.goto("/methodology");
    const toc = page.getByRole("navigation", { name: "On this page" });
    await toc.getByRole("link", { name: /Evidence ledger/ }).click();
    await expect(page).toHaveURL(/#sources$/);
    const ledgerRows = page.locator("tr[data-kind]");
    const total = await ledgerRows.count();
    expect(total).toBeGreaterThan(100);
    await page.locator("label.ledger-pill", { hasText: "Official" }).click();
    const shown = await ledgerRows.evaluateAll((els) => els.filter((e) => getComputedStyle(e).display !== "none").length);
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(total);
    expect(await page.locator('tr[data-kind="official"]').count()).toBe(shown);

    await page.goto("/quality");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByRole("navigation", { name: "On this page" }).getByRole("link", { name: /Blind audit/ }).click();
    await expect(page).toHaveURL(/#audit$/);
  });

  test("API refuses cross-origin and malformed requests", async ({ request }) => {
    for (const path of ["/api/brief", "/api/analyze"]) {
      const cross = await request.post(path, { headers: { Origin: "https://evil.example", "Content-Type": "application/json" }, data: { text: "women in metros" } });
      expect(cross.status(), path).toBe(403);
      const notJson = await request.post(path, { headers: { "Content-Type": "text/plain" }, data: "hello" });
      expect(notJson.status(), path).toBe(415);
    }
    const bad = await request.post("/api/brief", { headers: { "Content-Type": "application/json" }, data: { text: "" } });
    expect(bad.status()).toBe(400);
    const long = await request.post("/api/brief", { headers: { "Content-Type": "application/json" }, data: { text: "x".repeat(2500) } });
    expect(long.status()).toBe(400);
    const badIds = await request.post("/api/analyze", { headers: { "Content-Type": "application/json" }, data: { ids: ["../etc"], state: "", budget: null, allocation: "equal" } });
    expect(badIds.status()).toBe(400);
    const noIds = await request.post("/api/analyze", { headers: { "Content-Type": "application/json" }, data: { ids: [], state: "", budget: null, allocation: "equal" } });
    expect(noIds.status()).toBe(400);
    const huge = await request.post("/api/analyze", { headers: { "Content-Type": "application/json" }, data: { ids: ["zee5"], state: "x".repeat(9000), budget: null, allocation: "equal" } });
    expect(huge.status()).toBe(413);
  });

  test("security headers are set", async ({ request }) => {
    const res = await request.get("/");
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("default-src 'self'");
    expect(h["x-content-type-options"]).toBe("nosniff");
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["referrer-policy"]).toBeTruthy();
  });
});

test.describe("accessibility (axe, WCAG 2.2 AA)", () => {
  test.skip(({ isMobile }) => isMobile, "run once");
  // Entry animations are skipped so colour contrast is measured on the settled page.
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });
  const check = async (page: Page) => {
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(serious.map((v) => `${v.id}: ${v.nodes.length} × ${v.help} (${v.nodes[0]?.target.join(" ")})`)).toEqual([]);
  };
  test("explorer with the test brief", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("test-brief").click();
    await expect(cards(page).first()).toBeVisible();
    await check(page);
  });
  test("table view", async ({ page }) => {
    await page.goto("/?lang=Hindi");
    await page.getByRole("button", { name: "Table view" }).click();
    await expect(rows(page).first()).toBeVisible();
    await check(page);
  });
  test("detail dialog", async ({ page }) => {
    await page.goto("/?p=zee5");
    await expect(modal(page)).toBeVisible();
    await check(page);
  });
  test("shortlist plan with a read-out", async ({ page }) => {
    await page.goto("/");
    await page.getByTestId("test-brief").click();
    await shortlistFirstTwo(page);
    await page.getByRole("button", { name: "Open plan" }).click();
    const insights = page.getByTestId("plan-insights");
    await insights.getByRole("button", { name: "Analyze my choices" }).click();
    await expect(insights.getByText("Rules", { exact: true })).toBeVisible();
    await check(page);
  });
  test("brief dialog with a result", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Paste a brief" }).click();
    await page.getByTestId("brief-dialog").getByRole("button", { name: "Use the test brief" }).click();
    await expect(page.getByTestId("brief-result")).toBeVisible();
    await check(page);
  });
  // Dark is the visitor's stored choice (what the theme switch saves); light is the default.
  const chooseDark = (page: Page) => page.addInitScript(() => localStorage.setItem("theme", "dark"));
  test("dark theme", async ({ page }) => {
    await chooseDark(page);
    await page.goto("/?lang=Tamil");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await check(page);
    await page.goto("/?p=jiohotstar");
    await expect(modal(page)).toBeVisible();
    await check(page);
  });
  test("quality and methodology pages, light and dark", async ({ page }) => {
    for (const theme of ["light", "dark"] as const) {
      if (theme === "dark") await chooseDark(page);
      await page.goto("/quality");
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await check(page);
      await page.goto("/methodology");
      await check(page);
    }
  });
});

test("mobile: no page is wider than the phone @mobile", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile only");
  // Anything wider than the screen makes a phone zoom the whole page out.
  for (const path of ["/", "/?g=Female&age=25-34&geo=metros", "/quality", "/methodology"]) {
    await page.goto(path);
    const { client, scroll } = await page.evaluate(() => ({ client: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    expect(scroll, path).toBeLessThanOrEqual(client);
  }
});

test("mobile: cards, the + button and the detail dialog work @mobile", async ({ page, isMobile }) => {
  test.skip(!isMobile, "mobile only");
  await page.goto("/");
  await page.getByTestId("test-brief").click();
  const first = cards(page).first();
  await expect(first).toBeVisible();
  await expect(first).toContainText("JioHotstar");
  await expect(page.getByTestId("results-table")).toBeHidden();
  await first.getByRole("button", { name: /^Shortlist / }).click();
  await expect(page.getByText("1 shortlisted")).toBeVisible();
  await first.getByRole("button", { name: "JioHotstar", exact: true }).click();
  await expect(modal(page)).toBeVisible();
  await page.getByRole("button", { name: "Close details" }).click();
  await expect(modal(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Open plan" }).click();
  await expect(page.getByTestId("plan-sheet")).toBeVisible();
});
