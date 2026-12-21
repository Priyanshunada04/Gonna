// Browser click-through of both ways into saving a reel: Home → "Save a reel" (paste a
// link) and /save?u=<link>, and of My week (tell it your week, clash prompts). Drives the locally installed Chrome via playwright-core.
//
//   pnpm dev            # in another terminal
//   pnpm test:e2e
//
// Env: E2E_BASE_URL (default http://localhost:3000), CHROME_PATH (default: the installed
// Google Chrome), E2E_SCREENSHOTS (default test-results/e2e).
// /api/analyze-reel and /api/parse-week are mocked, so nothing is sent to Anthropic.
// Runs in demo mode (gonna.mode = demo), with the demo's storage keys (gonna.demo.*), and
// offline: photos and fonts are served locally (offline.mjs).
//
// Times come from the free-time engine and the seed week (src/lib/my-week.ts, a made-up
// student): the demo clock starts at Sun, Nov 15, 7 AM; Sun has study 1–4 PM, Mon gym 7–8,
// a bio lecture 10–11:30 and a library shift 2–6 PM, Tue a stats lab 9–10:30 and calc
// 12:30–2, Thu the same classes and nothing after 2 PM.
//
// The sections live in scripts/e2e/demo/ (shared helpers in lib.mjs and week-lib.mjs) and run
// here in order, one browser for all of them.
import { browser, failureCount, outDir } from './demo/lib.mjs'
import { run as outcomes } from './demo/outcomes.mjs'
import { run as saveMore } from './demo/save-more.mjs'
import { run as save } from './demo/save.mjs'
import { run as weekFixes } from './demo/week-fixes.mjs'
import { run as weekMore } from './demo/week-more.mjs'
import { run as week } from './demo/week.mjs'

for (const section of [save, saveMore, week, weekMore, weekFixes, outcomes]) await section()

await browser.close()
const failures = failureCount()
console.log(`\n${failures ? `${failures} FAILED` : 'All checks passed'} · screenshots in ${outDir}`)
process.exit(failures ? 1 : 0)
