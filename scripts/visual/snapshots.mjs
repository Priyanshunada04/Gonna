// Visual snapshots of every view at 390×844, in the seeded and the empty state, and a
// pixel-by-pixel comparison of two sets. Used to prove a refactor changes nothing visible,
// and as before/after pictures for the case study.
//
//   pnpm dev                                                   # in another terminal
//   node scripts/visual/snapshots.mjs --out docs/visual/baseline
//   node scripts/visual/snapshots.mjs --out test-results/visual/current
//   node scripts/visual/snapshots.mjs --compare docs/visual/baseline test-results/visual/current
//
// `pnpm test:visual` captures into test-results/visual/current and compares with
// docs/visual/phase-4. The views are in views.mjs and views-phase4.mjs. Deterministic on purpose: the demo clock is fixed (Sun, Nov 15, 7 AM),
// the two APIs are mocked, the seed photos and fonts are the app's own
// (public/demo, public/fonts), nothing may reach the internet, Chrome rasterises text with fixed flags,
// motion is reduced, and each capture waits for every font and image.
//
// Env: E2E_BASE_URL (default http://localhost:3000), CHROME_PATH (default: installed Chrome).
import { mkdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { myWeekReply } from '../../src/lib/my-week.ts'
import { compareSets } from './compare.mjs'
import { renderFlags, serveFontsLocally } from './local-fonts.mjs'
import { base, realViews, seededOnly, views } from './views.mjs'
import { phase4Demo, phase4Real } from './views-phase4.mjs'

const args = process.argv.slice(2)
const viewport = { width: 390, height: 844 }
const analysis = (hours) => ({
  name: { value: 'Tartine Manufactory', source: 'Tartine Manufactory', confidence: 0.92 },
  type: { value: 'bakery', source: 'Fresh croissants daily', confidence: 0.9 },
  area: { value: 'Mission', source: 'Mission District', confidence: 0.8 },
  hours: { value: hours, source: hours, confidence: 0.7 },
  cost: { value: '$$', source: '$$', confidence: 0.6 },
  dates: { value: '', source: '', confidence: 0 },
})
// A week change that runs into the seed SFMOMA plan (Thu 6 PM), for the clash card.
const midtermReply = {
  mode: 'update',
  commitments: [
    {
      title: 'Midterm',
      type: 'class',
      days: [4],
      start: '17:00',
      end: '19:00',
      date: '2026-11-19',
      skip: [],
    },
  ],
  remove: [],
  change: [],
  question: null,
}

const launch = () =>
  chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH, headless: true, args: renderFlags }
      : { channel: 'chrome', headless: true, args: renderFlags },
  )

// ---------- compare
if (args[0] === '--compare') await compareSets(args[1], args[2], launch)

// ---------- capture
const outIndex = args.indexOf('--out')
const outDir = path.resolve(outIndex >= 0 ? args[outIndex + 1] : 'test-results/visual/current')
try {
  await fetch(base)
} catch {
  console.error(`Gonna isn't reachable at ${base}. Start it with \`pnpm dev\` first.`)
  process.exit(1)
}
await rm(outDir, { recursive: true, force: true })
await mkdir(outDir, { recursive: true })
const browser = await launch()
let count = 0
// Requests that were neither to the app nor answered from a local fixture (refused, logged).
const outside = []

// A fresh phone-sized page in demo mode. `empty`: no plans and no week on first load (the
// seed is skipped). `real`: real mode instead, at that local time (America/Los_Angeles).
async function newPage({ empty = false, hours = '8 AM–5 PM', week = myWeekReply, real } = {}) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    timezoneId: 'America/Los_Angeles',
  })
  const page = await context.newPage()
  if (real) await page.clock.setFixedTime(new Date(`${real}:00-08:00`))
  else await page.addInitScript(() => localStorage.setItem('gonna.mode', 'demo'))
  if (empty)
    await page.addInitScript(() => {
      if (sessionStorage.getItem('snapshots.empty')) return
      sessionStorage.setItem('snapshots.empty', '1')
      localStorage.setItem('gonna.demo.plans', '[]')
      localStorage.setItem('gonna.demo.commitments', '[]')
    })
  // Registered first, so it runs last: every request the routes below don't answer locally
  // must be to the app itself. Anything else is refused and fails the run.
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (new URL(url).origin === new URL(base).origin) return route.fallback()
    outside.push(url)
    console.log(`OUTSIDE  ${url}`)
    return route.abort()
  })
  await serveFontsLocally(page)
  await page.route('**/api/analyze-reel', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(analysis(hours)),
    }),
  )
  await page.route('**/api/parse-week', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(week) }),
  )
  return { context, page }
}

// Waits for fonts, every image and two frames, then captures the viewport. The Next.js dev
// badge (dev only, not part of the app) is hidden.
async function snap(page, state, name) {
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important; }' })
  await page.evaluate(async () => {
    await document.fonts.ready
    // Loaded and fully decoded (the fixtures are progressive JPEGs, drawn in passes).
    await Promise.all(
      [...document.images].map(async (image) => {
        if (!image.complete)
          await new Promise((done) => {
            image.addEventListener('load', done, { once: true })
            image.addEventListener('error', done, { once: true })
          })
        await image.decode().catch(() => {})
      }),
    )
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
  })
  await page.waitForFunction(() => [...document.images].every((image) => image.complete))
  await page.screenshot({
    path: path.join(outDir, `${state}-${String(++count).padStart(2, '0')}-${name}.png`),
    animations: 'disabled',
    caret: 'hide',
  })
}

// Phase 4's views come last, so the earlier views keep their numbers.
for (const [state, list] of [
  ['seeded', { ...views, ...seededOnly }],
  ['empty', views],
  ['real', { ...realViews, ...phase4Real }],
  ['seeded', phase4Demo],
]) {
  for (const [name, go] of Object.entries(list)) {
    const options =
      name === 'reschedule'
        ? { hours: '7 AM–10 AM' }
        : name === 'my-week-clash'
          ? { week: midtermReply }
          : {}
    const { context, page } = await newPage({
      ...options,
      empty: state === 'empty',
      real: state === 'real' ? '2026-12-07T09:00' : undefined,
    })
    try {
      await go({ page })
      await snap(page, state, name)
      console.log(`shot  ${state} ${name}`)
    } catch (error) {
      console.log(`FAIL  ${state} ${name}  (${error.message.split('\n')[0]})`)
      process.exitCode = 1
    }
    await context.close()
  }
}
await browser.close()
console.log(`\n${count} snapshots in ${outDir}, ${outside.length} outside requests`)
if (outside.length) process.exitCode = 1
