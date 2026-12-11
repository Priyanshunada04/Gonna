// Visual snapshots of every view at 390×844, in the seeded and the empty state, and a
// pixel-by-pixel comparison of two sets. Used to prove a refactor changes nothing visible,
// and as before/after pictures for the case study.
//
//   pnpm dev                                                   # in another terminal
//   node scripts/visual/snapshots.mjs --out docs/visual/baseline
//   node scripts/visual/snapshots.mjs --out test-results/visual/current
//   node scripts/visual/snapshots.mjs --compare docs/visual/baseline test-results/visual/current
//
// `pnpm test:visual` captures into test-results/visual/current and compares with the
// baseline. Deterministic on purpose: the demo clock is fixed (Sun, Nov 15, 7 AM), the two
// APIs are mocked, the seed photos come from scripts/visual/fixtures instead of Unsplash,
// motion is reduced, and each capture waits for fonts and every image.
//
// Env: E2E_BASE_URL (default http://localhost:3000), CHROME_PATH (default: installed Chrome).
import { mkdir, readdir, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { myWeekReply, myWeekText } from '../../src/lib/my-week.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const args = process.argv.slice(2)
const reel = 'https://www.instagram.com/reel/C8xAbc123/?igsh=xyz'
const viewport = { width: 390, height: 844 }
const fixtures = {
  'photo-1784588546615': path.join(here, 'fixtures/museum.jpg'),
  'photo-1704243439933': path.join(here, 'fixtures/trail.jpg'),
}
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
      ? { executablePath: process.env.CHROME_PATH, headless: true }
      : { channel: 'chrome', headless: true },
  )

// ---------- compare
if (args[0] === '--compare') {
  const [before, after] = args.slice(1)
  if (!before || !after) {
    console.error('Usage: --compare <before dir> <after dir>')
    process.exit(1)
  }
  const pngs = async (dir) => (await readdir(dir)).filter((name) => name.endsWith('.png')).sort()
  const [a, b] = [await pngs(before), await pngs(after)]
  const browser = await launch()
  const page = await browser.newPage()
  let failures = 0
  for (const name of [...new Set([...a, ...b])].sort()) {
    if (!a.includes(name) || !b.includes(name)) {
      console.log(`FAIL  ${name}  (only in ${a.includes(name) ? before : after})`)
      failures++
      continue
    }
    const load = async (dir) =>
      `data:image/png;base64,${(await readFile(path.join(dir, name))).toString('base64')}`
    // Decode both in Chrome and compare every pixel; report how many differ and where.
    const result = await page.evaluate(
      async ([first, second]) => {
        const pixels = async (src) => {
          const image = new Image()
          image.src = src
          await image.decode()
          const canvas = new OffscreenCanvas(image.width, image.height)
          const context = canvas.getContext('2d')
          context.drawImage(image, 0, 0)
          return {
            width: image.width,
            height: image.height,
            data: context.getImageData(0, 0, image.width, image.height).data,
          }
        }
        const [x, y] = [await pixels(first), await pixels(second)]
        if (x.width !== y.width || x.height !== y.height)
          return { size: `${x.width}×${x.height} vs ${y.width}×${y.height}` }
        let count = 0
        let box = null
        for (let i = 0; i < x.data.length; i += 4) {
          if (
            x.data[i] === y.data[i] &&
            x.data[i + 1] === y.data[i + 1] &&
            x.data[i + 2] === y.data[i + 2] &&
            x.data[i + 3] === y.data[i + 3]
          )
            continue
          count++
          const [px, py] = [(i / 4) % x.width, Math.floor(i / 4 / x.width)]
          box = box
            ? [
                Math.min(box[0], px),
                Math.min(box[1], py),
                Math.max(box[2], px),
                Math.max(box[3], py),
              ]
            : [px, py, px, py]
        }
        return { count, box }
      },
      [await load(before), await load(after)],
    )
    const ok = !result.size && result.count === 0
    if (!ok) failures++
    console.log(
      `${ok ? 'SAME' : 'FAIL'}  ${name}${
        result.size
          ? `  (size ${result.size})`
          : result.count
            ? `  (${result.count} pixels differ in ${result.box.join(',')})`
            : ''
      }`,
    )
  }
  await browser.close()
  console.log(
    `\n${failures ? `${failures} DIFFERENT` : 'All snapshots identical'} (${b.length} compared)`,
  )
  process.exit(failures ? 1 : 0)
}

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
  await page.route('https://images.unsplash.com/**', async (route) => {
    const id = Object.keys(fixtures).find((key) => route.request().url().includes(key))
    if (!id) return route.abort()
    return route.fulfill({
      status: 200,
      contentType: 'image/jpeg',
      body: await readFile(fixtures[id]),
    })
  })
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

const setClock = async (page, value) => {
  await page.locator('.demo-clock').click()
  await page.fill('.clock-sheet input[type=datetime-local]', value)
  await page.getByRole('button', { name: 'Set demo time' }).click()
}
const toDetails = async (page) => {
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await page.getByRole('button', { name: 'Save the plan' }).click()
}
const toConfirm = async (page) => {
  await toDetails(page)
  await page.getByRole('button', { name: /Add a screenshot/ }).click()
  await page.setInputFiles('input[type=file]', {
    name: 'reel.jpg',
    mimeType: 'image/jpeg',
    buffer: await readFile(fixtures['photo-1784588546615']),
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Save details' }).waitFor()
}
const openWeek = async (page) => {
  await page.goto(base)
  await page.getByRole('button', { name: 'My week', exact: true }).click()
}
const tellWeek = async (page, words) => {
  if (!(await page.locator('#week-text').count()))
    await page.getByRole('button', { name: 'or type it instead' }).click()
  await page.fill('#week-text', words)
  await page.getByRole('button', { name: 'Read my week' }).click()
  await page.locator('.week-draft').waitFor()
}

// Each view: [name, how to get there]. Every one starts from a fresh page.
const views = {
  home: async ({ page }) => page.goto(base),
  'save-link': async ({ page }) => {
    await page.goto(base)
    await page.getByRole('button', { name: 'Save a reel' }).click()
  },
  'save-link-filled': async ({ page }) => {
    await page.goto(base)
    await page.getByRole('button', { name: 'Save a reel' }).click()
    await page.fill('#reel-link', reel)
  },
  when: async ({ page }) => page.goto(`${base}/save?u=${encodeURIComponent(reel)}`),
  'when-someday': async ({ page }) => {
    await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
    await page.getByRole('button', { name: 'Someday' }).click()
  },
  details: async ({ page }) => toDetails(page),
  'details-name': async ({ page }) => {
    await toDetails(page)
    await page.getByRole('button', { name: /Name it in a few words/ }).click()
  },
  'add-screenshot': async ({ page }) => {
    await toDetails(page)
    await page.getByRole('button', { name: /Add a screenshot/ }).click()
  },
  confirm: async ({ page }) => toConfirm(page),
  'home-toast': async ({ page }) => {
    await toConfirm(page)
    await page.getByRole('button', { name: 'Save details' }).click()
  },
  'my-week': async ({ page }) => openWeek(page),
  'my-week-typing': async ({ page }) => {
    await openWeek(page)
    await page.getByRole('button', { name: 'or type it instead' }).click()
    await page.fill('#week-text', myWeekText)
  },
  'my-week-heard': async ({ page }) => {
    await openWeek(page)
    await tellWeek(page, myWeekText)
  },
  'demo-clock': async ({ page }) => {
    await page.goto(base)
    await page.locator('.demo-clock').click()
  },
}
const seededOnly = {
  reschedule: async ({ page }) => {
    // Tue 10:30 AM is after a 10 AM closing.
    await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
    await page.getByRole('button', { name: /Tue 10:30 AM/ }).click()
    await page.getByRole('button', { name: 'Save the plan' }).click()
    await page.getByRole('button', { name: /Add a screenshot/ }).click()
    await page.setInputFiles('input[type=file]', {
      name: 'reel.jpg',
      mimeType: 'image/jpeg',
      buffer: await readFile(fixtures['photo-1784588546615']),
    })
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Save details' }).click()
    await page.getByRole('button', { name: 'Keep my time' }).waitFor()
  },
  'lock-notification': async ({ page }) => {
    await page.goto(base)
    await setClock(page, '2026-11-19T17:40')
  },
  moment: async ({ page }) => {
    await page.goto(base)
    await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
  },
  'moment-no-picture': async ({ page }) => {
    await toDetails(page)
    await page.getByRole('button', { name: 'Skip for now' }).click()
    await page.locator('.plan-row', { hasText: 'Saved reel' }).click()
  },
  'did-you-make-it': async ({ page }) => {
    await page.goto(base)
    await setClock(page, '2026-11-19T20:00')
  },
  'still-want': async ({ page }) => {
    await page.goto(base)
    for (let push = 2; push <= 3; push++) {
      await page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).click()
      await page.getByRole('button', { name: 'Next week' }).click()
    }
    await page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).click()
    // The "Moved …" toast from the last push would differ in timing; wait for it to go.
    await page
      .locator('.toast')
      .waitFor({ state: 'detached', timeout: 10_000 })
      .catch(() => {})
  },
  'my-week-clash': async ({ page }) => {
    await openWeek(page)
    await tellWeek(page, 'Midterm Thursday 5–7')
    await page.getByRole('button', { name: 'Looks right' }).click()
    await page.locator('.week-clash').waitFor()
  },
}

// Real mode (Phases 2 and 3), at fixed local times: Mon, Dec 7, 2026, 9 AM unless a view moves on.
const realSave = async (page) => {
  await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
  await toDetails(page)
  await page.getByRole('button', { name: 'Skip for now' }).click()
  return JSON.parse(await page.evaluate(() => localStorage.getItem('gonna.real.plans'))).at(-1).when
}
const reopenAt = async (page, local) => {
  await page.clock.setFixedTime(new Date(`${local}:00-08:00`))
  await page.goto(base)
  await page.locator('.home-title, .checkin-copy').first().waitFor()
}
const minus20 = (when) => {
  const date = new Date(new Date(`${when}:00-08:00`).getTime() - 20 * 60_000 - 8 * 3_600_000)
  return date.toISOString().slice(0, 16)
}
const realViews = {
  'first-run': async ({ page }) => page.goto(base),
  home: async ({ page }) => {
    await page.goto(base)
    await page.getByRole('button', { name: 'Set up my week' }).click()
    await page.getByRole('button', { name: 'Go back' }).click()
  },
  'due-banner': async ({ page }) => reopenAt(page, minus20(await realSave(page))),
  // Saved for later today (Mon, Dec 7); the evening is missed and the app opens Tuesday.
  'did-you-make-it-next-day': async ({ page }) => {
    await realSave(page)
    await reopenAt(page, '2026-12-08T08:30')
  },
  // Phase 3: "Add to calendar" on the Saved step and the moment card, Home's offer of a moved
  // plan's new time, and /plan/<id> for a plan this browser doesn't have.
  'saved-add-to-calendar': async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
    await toDetails(page)
  },
  'moment-add-to-calendar': async ({ page }) => {
    await realSave(page)
    await page.locator('.plan-row').first().click()
  },
  'calendar-moved': async ({ page }) => {
    await realSave(page)
    await page.locator('.plan-row').first().click()
    await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Add to calendar', exact: true }).click(),
    ])
    await page.getByRole('button', { name: 'Next week' }).click()
    // Reopened, so the "Moved…" toast isn't in the picture.
    await page.goto(base)
    await page.locator('.calendar-update').waitFor()
  },
  'plan-not-on-this-phone': async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
    await page.goto(`${base}/plan/reel-not-here`)
    await page.locator('.plan-missing-content').waitFor()
  },
}

for (const [state, list] of [
  ['seeded', { ...views, ...seededOnly }],
  ['empty', views],
  ['real', realViews],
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
console.log(`\n${count} snapshots in ${outDir}`)
