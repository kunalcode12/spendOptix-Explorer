// Secret scan, run by `npm run verify` before anything is pushed.
// 1. Every file git would track (respecting .gitignore) is searched for key-shaped strings.
// 2. Files that must stay private (.env.local, the explainer, the submission email) must be ignored.
// Matches are reported by file and line with the value redacted; any hit fails the run.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

const PATTERNS: [string, RegExp][] = [
  ["Groq API key", /gsk_[A-Za-z0-9]{20,}/],
  ["OpenAI-style key", /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}/],
  ["Anthropic key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["Google API key", /AIza[0-9A-Za-z_-]{35}/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["GitHub token", /\bgh[pousr]_[A-Za-z0-9]{30,}/],
  ["Slack token", /\bxox[abprs]-[A-Za-z0-9-]{10,}/],
  ["Vercel token", /\bvercel_[A-Za-z0-9]{20,}/i],
  ["Private key block", /-----BEGIN (?:RSA |EC |OPENSSH |)PRIVATE KEY-----/],
  ["Key assigned in env style", /^\s*[A-Z0-9_]*(?:API_KEY|SECRET|TOKEN|PASSWORD)\s*=\s*[^\s#]{12,}/m],
];

const MUST_BE_IGNORED = [".env.local", "PRIVATE_EXPLAINER.md", "SUBMISSION_EMAIL.md"];
const SKIP_EXT = /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|pdf|zip)$/i;

function git(args: string[]): string {
  return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function trackedFiles(): string[] {
  return git(["ls-files", "--cached", "--others", "--exclude-standard", "-z"])
    .split("\0")
    .filter(Boolean);
}

let failures = 0;

for (const file of MUST_BE_IGNORED) {
  let ignored = false;
  try {
    git(["check-ignore", "-q", file]);
    ignored = true;
  } catch {
    ignored = false;
  }
  if (!ignored) {
    console.error(`FAIL ${file} is not ignored by git`);
    failures++;
  }
}

const files = trackedFiles();
let scanned = 0;
for (const file of files) {
  if (SKIP_EXT.test(file) || !existsSync(file)) continue;
  if (statSync(file).size > 5_000_000) continue;
  const text = readFileSync(file, "utf8");
  scanned++;
  const lines = text.split(/\r?\n/);
  lines.forEach((line, i) => {
    for (const [name, re] of PATTERNS) {
      if (re.test(line)) {
        console.error(`FAIL ${file}:${i + 1} looks like a ${name} (value redacted)`);
        failures++;
      }
    }
  });
}

if (failures > 0) {
  console.error(`scan:secrets found ${failures} problem(s) in ${scanned} files.`);
  process.exit(1);
}
console.log(`scan:secrets OK: ${scanned} tracked files clean; ${MUST_BE_IGNORED.join(", ")} ignored.`);
