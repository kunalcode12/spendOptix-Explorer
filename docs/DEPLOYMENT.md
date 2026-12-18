# Deployment

The app runs on Vercel as a standard Next.js project. It needs no database and no login. The AI steps are optional: without a key, briefs are read by the rule parser alone and the plan read-out comes from templates.

## Current deployment

| | |
|---|---|
| Production URL | https://spendoptix-inventory-explorer-five.vercel.app |
| Vercel project | `spendoptix-inventory-explorer` |
| Framework preset | Next.js (detected automatically) |
| Build command | `next build` (default) |
| Node.js | `>=20.9` (from `package.json` engines) |

**Share only the production URL.** By default, Vercel puts each deployment's own URL (`…-<hash>-<team>.vercel.app`) behind a Vercel login. The production domain above is public.

## Environment variables

| Name | Required | Value |
|---|---|---|
| `GROQ_API_KEY` | No | A Groq API key from https://console.groq.com/keys. Enables both AI steps: reading a brief ("Paste a brief" and the bar at the top) and the plan read-out ("Analyze my choices"). |
| `LLM_BASE_URL` | No | Any OpenAI-compatible endpoint. Default `https://api.groq.com/openai/v1`. |
| `LLM_MODEL` | No | Default `openai/gpt-oss-20b`. |

The key is read only on the server, by `src/app/api/brief/route.ts` and `src/app/api/analyze/route.ts`. It is never sent to the browser.

## Add the Groq key (optional)

1. Open https://vercel.com and sign in.
2. Open the **spendoptix-inventory-explorer** project.
3. Go to **Settings** → **Environment Variables**.
4. Fill in the new variable:
   - **Key:** `GROQ_API_KEY`
   - **Value:** paste your key. Do not paste it anywhere else.
   - **Environments:** tick **Production** (and **Preview** if you want it there too).
5. Click **Save**.
6. Environment variables apply only to new deployments, so redeploy:
   1. Open the **Deployments** tab.
   2. Open the **⋯** menu on the latest production deployment.
   3. Click **Redeploy**, then **Redeploy** again to confirm.
7. Check it works:
   1. Open the production URL in a private window.
   2. Click **Paste a brief**, then **Use the test brief**. The status line should read "+ AI (openai/gpt-oss-20b): …" instead of "AI step not configured on this server".
   3. Click **Try the test brief**, add two properties with their **+** buttons, click **Open plan**, then **Analyze my choices**. The read-out should carry an **AI** badge with the model name. A **Rules** badge comes with a note saying why, for example a rate limit, or an answer that cited a number not in the plan.

## Redeploy after a change

Either option works.

**A. From your machine (Vercel CLI).** Run this in the project folder:

```bash
npx vercel deploy --prod
```

The first run asks you to log in and link the folder to the project; `.vercel/` is git-ignored. `.vercelignore` keeps `.env*` files, the private notes and the assignment inputs out of the upload.

**B. From GitHub (automatic deploys).**
1. Push the repository to GitHub.
2. In Vercel, open the project, then **Settings** → **Git** → **Connect Git Repository**, and pick the repository.
3. From then on, every push to the default branch deploys to production. Other branches get preview deployments, which are behind a Vercel login by default.

## Deploy from scratch (a new Vercel account)

1. In Vercel, click **Add New…** → **Project** → **Import Git Repository**, and pick the repository.
2. Leave the settings as detected: Framework preset **Next.js**, with the default build and output settings.
3. Optional: open **Environment Variables** and add `GROQ_API_KEY` as above.
4. Click **Deploy**. Vercel shows the production URL when the build finishes, after about a minute.

## Check a deployment

1. **Logged out.** Open the production URL in a private or incognito window. The explorer should load with no login prompt.
2. **Full test suite against the live site** (from the project folder):

   ```bash
   # macOS / Linux
   E2E_BASE_URL=https://spendoptix-inventory-explorer-five.vercel.app npx playwright test
   ```
   ```powershell
   # Windows PowerShell
   $env:E2E_BASE_URL = "https://spendoptix-inventory-explorer-five.vercel.app"; npx playwright test
   ```

   Run `npx playwright install chromium` once first if Playwright has no browser yet. The AI routes are mocked in these tests, so they pass with or without a key.
3. **Security headers:** `curl -I https://spendoptix-inventory-explorer-five.vercel.app` should list `content-security-policy`, `strict-transport-security`, `x-frame-options: DENY` and `permissions-policy`.

## Roll back

1. Open the **Deployments** tab and find the last good production deployment.
2. Open its **⋯** menu and click **Promote to Production** (Vercel's instant rollback). No rebuild is needed.

## Run the production build locally

```bash
npm run go       # install, build, and serve on http://localhost:3000
```

To use the AI step locally:
1. Copy `.env.example` to `.env.local`.
2. Set `GROQ_API_KEY` in `.env.local`. The file is git-ignored.
3. Restart the server.

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| The brief dialog says "AI step not configured on this server" | No `GROQ_API_KEY` in this environment, or the variable was added without redeploying. Add it and redeploy. |
| The AI status says it failed or was rate-limited | Each AI route allows 6 requests a minute per visitor and 20 overall per server instance. Wait a minute; the rule parser's result still applies. |
| The plan read-out shows **Rules** with "not configured on this server" | No `GROQ_API_KEY` in this environment, or the variable was added without redeploying. The template read-out uses the same numbers, so it is still correct. |
| A deployment URL asks for a Vercel login | That is a per-deployment URL behind Vercel Authentication. Use the production URL, or turn protection off under **Settings** → **Deployment Protection**. |
| `npm run verify` stops with "inventory.v1.json is out of date" | A data input (CSV, curated file, ledger or rules) changed without rebuilding. Run `npm run data`, then `npm run verify` again. |
