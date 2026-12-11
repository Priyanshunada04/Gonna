// Shared by the demo click-through (scripts/e2e/clickthrough.mjs and scripts/e2e/demo/*):
// the browser, a fresh demo-mode page with offline fixtures and a mocked /api/analyze-reel,
// the pass/fail log and small page helpers.
import { mkdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { serveExternalLocally } from '../offline.mjs'

export const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
export const outDir = path.resolve(process.env.E2E_SCREENSHOTS || 'test-results/e2e')
export const reel = 'https://www.instagram.com/reel/C8xAbc123/?igsh=xyz'
export const analysis = (hours = '8 AM–5 PM') => ({
  name: { value: 'Tartine Manufactory', source: 'Tartine Manufactory', confidence: 0.92 },
  // `type` is a category, not copied text; the source quote is the evidence.
  type: { value: 'bakery', source: 'Fresh croissants daily', confidence: 0.9 },
  area: { value: 'Mission', source: 'Mission District', confidence: 0.8 },
  hours: { value: hours, source: hours, confidence: 0.7 },
  cost: { value: '$$', source: '$$', confidence: 0.6 },
  dates: { value: '', source: '', confidence: 0 },
})
// The three suggestions for the seed week at the start of the demo.
export const seedSuggestions = [
  'Today 8 AM · free until 1 PM',
  'Tomorrow 8 AM · free until 10 AM',
  'Tue 10:30 AM · free until 12:30 PM',
]

let failures = 0
export const failureCount = () => failures
let shot = 0
export const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
export const snap = (page, name) =>
  page.screenshot({ path: path.join(outDir, `${String(++shot).padStart(2, '0')}-${name}.png`) })
export const text = (page, selector) => page.locator(selector).first().innerText()
export const hasNotification = async (page) => (await page.locator('.notification').count()) > 0
// On Home: the greeting and "Coming up" list, and neither the moment card nor the lock screen.
export const onHome = async (page) =>
  (await page.locator('.home-title h1').count()) === 1 &&
  (await page.locator('.coming-up:not(.someday)').count()) === 1 &&
  (await page.locator('.moment-screen').count()) === 0 &&
  (await page.locator('.lock-screen').count()) === 0
// Sets the demo clock through its sheet, like a person would.
export async function setClock(page, value) {
  await page.locator('.demo-clock').click()
  await page.fill('.clock-sheet input[type=datetime-local]', value)
  await page.getByRole('button', { name: 'Set demo time' }).click()
}
export const homeRowTime = (page, title) =>
  page.locator('.coming-up:not(.someday) .plan-row', { hasText: title }).locator('em').innerText()
export const momentWhen = (page) =>
  page.locator('.moment-meta span').first().locator('b').innerText()
export const chips = async (page) =>
  (await page.locator('.suggestion-chip').allInnerTexts()).map((chip) =>
    chip.replace(/\n+/g, ' · '),
  )
export const statLine = (page) => text(page, '.stat-line')
// The one toast (confirmation or Undo); '' when there's none.
export const toastText = async (page) =>
  (await page.locator('.toast > span').count()) ? text(page, '.toast > span') : ''
// Every picture is a screenshot thumbnail or one of the seed plans' photos.
export const seedPhotos = ['photo-1784588546615', 'photo-1704243439933']
export const onlyOwnPictures = (page) =>
  page.evaluate(
    (allowed) =>
      [...document.querySelectorAll('img')].every(
        ({ src }) => src.startsWith('data:image/') || allowed.some((id) => src.includes(id)),
      ),
    seedPhotos,
  )
export const storedPlanById = (page, id) =>
  page.evaluate(
    (planId) =>
      JSON.parse(localStorage.getItem('gonna.demo.plans')).find(({ id }) => id === planId),
    id,
  )
export const lastPlan = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.demo.plans')).at(-1))

export async function saveViaLink(page, chip) {
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  if (chip) await page.getByRole('button', { name: chip }).click()
  await page.getByRole('button', { name: 'Save the plan' }).click()
}
export async function addScreenshot(page) {
  await page.getByRole('button', { name: /Add a screenshot/ }).click()
  await page.setInputFiles('input[type=file]', {
    name: 'reel.png',
    mimeType: 'image/png',
    buffer: await page.screenshot({ type: 'png' }), // any real image will do
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Save details' }).waitFor()
}

try {
  await fetch(base)
} catch {
  console.error(`Gonna isn't reachable at ${base}. Start it with \`pnpm dev\` first.`)
  process.exit(1)
}
await rm(outDir, { recursive: true, force: true })
await mkdir(outDir, { recursive: true })

export const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH, headless: true }
    : { channel: 'chrome', headless: true },
)

export async function newPage({ clipboard = true, hours } = {}) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 950 } })
  if (clipboard)
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  const page = await context.newPage()
  // This suite walks the demo (seed plans, sample week, demo clock); real mode has its own
  // checks in scripts/e2e/real-time.mjs.
  await page.addInitScript(() => localStorage.setItem('gonna.mode', 'demo'))
  await serveExternalLocally(page)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
  await page.route('**/api/analyze-reel', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(analysis(hours)),
    }),
  )
  return { context, page, errors }
}
