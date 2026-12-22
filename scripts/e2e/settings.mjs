// Browser checks for Phase 4's Settings, in real mode unless noted: the gear (named
// "Settings", 44px), check-in timing (15 min, off) through the Saved step, the calendar
// alarm and Home's banner, the evening check-in, AI reading of screenshots off, "Delete all
// my data" (in-app confirm, real data gone, demo kept), and the demo's own Settings.
//
//   pnpm dev            # in another terminal
//   node scripts/e2e/settings.mjs      (or pnpm test:e2e, which runs every suite)
//
// Offline (offline.mjs); no API is called. Time is Playwright's clock in Los Angeles.
// Env: E2E_BASE_URL (default http://localhost:3000), CHROME_PATH.
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { serveExternalLocally } from './offline.mjs'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const reel = 'https://www.instagram.com/reel/C8xAbc123/'
// December is PST (UTC-8).
const at = (local) => new Date(`${local}:00-08:00`)
const shift = (local, minutes) =>
  new Date(at(local).getTime() + (minutes - 8 * 60) * 60_000).toISOString().slice(0, 16)

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const count = (page, selector) => page.locator(selector).count()
const stored = (page, key) =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name) ?? 'null'), key)
const button = (page, name) => page.getByRole('button', { name, exact: true })

try {
  await fetch(base)
} catch {
  console.error(`Gonna isn't reachable at ${base}. Start it with \`pnpm dev\` first.`)
  process.exit(1)
}
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH, headless: true }
    : { channel: 'chrome', headless: true },
)

// A fresh browser at `local` time, past the first run. `analyses` counts screenshot reads.
async function newPage(local, { setUp = true } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 950 },
    timezoneId: 'America/Los_Angeles',
    acceptDownloads: true,
  })
  const page = await context.newPage()
  await serveExternalLocally(page)
  const errors = []
  const analyses = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
  await page.route('**/api/analyze-reel', (route) => {
    analyses.push(route.request().url())
    return route.fulfill({ status: 503, body: '{}' })
  })
  if (setUp) await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
  await page.clock.setFixedTime(at(local))
  return { context, page, errors, analyses }
}
const openSettings = async (page) => {
  await page.goto(base)
  await button(page, 'Settings').click()
  await page.locator('.settings-content').waitFor()
}
// Saves the shared reel at the first suggestion; stays on the Saved step. Returns its time.
async function saveToSavedStep(page) {
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await button(page, 'Save the plan').click()
  await page.locator('.saved-note').waitFor()
  return (await stored(page, 'gonna.real.plans')).at(-1).when
}
async function calendarFile(page) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 5000 }),
    button(page, 'Add to calendar').click(),
  ])
  return readFile(await download.path(), 'utf8')
}
const reopenAt = async (page, local) => {
  await page.clock.setFixedTime(at(local))
  await page.goto(base)
  await page.locator('.home-title, .checkin-copy').first().waitFor()
}

// ---------- 1. The gear, and the defaults
{
  console.log('\n== Settings: the way in, and the defaults')
  const { context, page, errors } = await newPage('2026-12-07T09:00')
  await page.goto(base)
  const gear = button(page, 'Settings')
  const box = await gear.boundingBox()
  check('Home has a button named "Settings"', (await gear.count()) === 1)
  check('at least 44×44', box?.width >= 44 && box?.height >= 44, `${box?.width}×${box?.height}`)
  await gear.click()
  check('opens Settings', (await page.locator('h1').innerText()) === 'Settings')
  check('check-in 30 min by default', await page.getByRole('radio', { name: '30 min' }).isChecked())
  check('evening check-in 8 PM', (await page.locator('#evening-hour').inputValue()) === '20')
  check('AI reading on', await page.getByRole('switch').isChecked())
  check('Try the demo is here', (await button(page, 'Try the demo').count()) === 1)
  check('no demo reset in real mode', (await button(page, 'Reset demo data').count()) === 0)
  await button(page, 'Go back').click()
  check('back to Home', (await count(page, '.home-title')) === 1)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 2. Check-in timing: 15 minutes, then off
{
  console.log('\n== Check-in timing')
  const { context, page, errors } = await newPage('2026-12-07T09:00')
  await openSettings(page)
  await page.getByText('15 min', { exact: true }).click()
  check('15 min is kept', (await stored(page, 'gonna.real.settings'))?.checkInLead === 15)
  const when = await saveToSavedStep(page)
  const checkIn = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(
    at(shift(when, -15)),
  )
  check(
    'the Saved step checks in 15 minutes before',
    (await page.locator('.saved-note').innerText()).includes(`I’ll check in at ${checkIn}.`),
    await page.locator('.saved-note').innerText(),
  )
  const ics = await calendarFile(page)
  check('the calendar alarm is 15 minutes before', ics.includes('TRIGGER:-PT15M'))
  await button(page, 'Skip for now').click()
  await reopenAt(page, shift(when, -20))
  check('no banner 20 minutes before', (await count(page, '.due-banner')) === 0)
  await reopenAt(page, shift(when, -15))
  check('the banner 15 minutes before', (await count(page, '.due-banner')) === 1)

  await openSettings(page)
  await page.getByText('Off', { exact: true }).click()
  check(
    'off says what it means',
    (await page.locator('.settings-group .field-help').first().innerText()).startsWith(
      'No check-in before plans.',
    ),
  )
  await reopenAt(page, shift(when, -5))
  check('off: no banner', (await count(page, '.due-banner')) === 0)
  await page.clock.setFixedTime(at('2026-12-07T09:00'))
  await saveToSavedStep(page)
  check(
    'off: the Saved step promises no check-in',
    !(await page.locator('.saved-note').innerText()).includes('check in'),
  )
  const quiet = await calendarFile(page)
  check('off: the calendar file has no alarm', !quiet.includes('VALARM'))
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 3. Evening check-in at 6 PM
{
  console.log('\n== Evening check-in time')
  const { context, page, errors } = await newPage('2026-12-07T09:00')
  await openSettings(page)
  await page.locator('#evening-hour').selectOption('18')
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await button(page, 'Save the plan').click()
  await button(page, 'Skip for now').click()
  const when = (await stored(page, 'gonna.real.plans')).at(-1).when
  const day = when.slice(0, 10)
  const due = when > `${day}T18:00` ? when : `${day}T18:00`
  await reopenAt(page, shift(due, -1))
  check('not before 6 PM', (await count(page, '.checkin-copy')) === 0)
  await reopenAt(page, due)
  check('"Did you make it?" at 6 PM', (await count(page, '.checkin-copy')) === 1, due)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 4. AI reading of screenshots off
{
  console.log('\n== AI reading off')
  const { context, page, errors, analyses } = await newPage('2026-12-07T09:00')
  await openSettings(page)
  await page.getByRole('switch').click()
  check(
    'says nothing is sent',
    (await page.locator('.settings-group .field-help').nth(2).innerText()).includes(
      'no screenshot is sent',
    ),
  )
  await saveToSavedStep(page)
  check(
    'no screenshot step',
    (await page.getByRole('button', { name: /Add a screenshot/ }).count()) === 0,
  )
  await page.getByRole('button', { name: /Type the details/ }).click()
  check(
    'an empty form to type in',
    (await page.locator('.header-title').innerText()) === 'Add details' &&
      (await page.locator('.fact-row input').first().inputValue()) === '' &&
      (await count(page, '.fact-row.missing')) === 0,
  )
  await page.getByRole('textbox', { name: 'What is it?' }).fill('Taco spot')
  await page.getByRole('textbox', { name: 'Area' }).fill('Mission')
  await button(page, 'Save details').click()
  const plan = (await stored(page, 'gonna.real.plans')).at(-1)
  check('the typed details are saved', plan.title === 'Taco spot' && plan.area === 'Mission')
  check('nothing was sent for reading', analyses.length === 0, String(analyses.length))
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 5. Delete all my data
{
  console.log('\n== Delete all my data')
  const { context, page, errors } = await newPage('2026-12-07T09:00')
  await page.addInitScript(() => {
    if (localStorage.getItem('gonna.demo.plans')) return
    localStorage.setItem('gonna.demo.plans', '[]')
    localStorage.setItem('gonna.demo.now', '"2026-11-15T07:00"')
  })
  await saveToSavedStep(page)
  await button(page, 'Skip for now').click()
  await openSettings(page)
  await page.getByText('60 min', { exact: true }).click()
  await button(page, 'Delete all my data').click()
  const sheet = page.getByRole('alertdialog', { name: 'Delete all my data?' })
  check('an in-app confirm, not a browser dialog', (await sheet.count()) === 1)
  check('says it can’t be undone', (await sheet.innerText()).includes('It can’t be undone.'))
  check(
    'the safe choice has focus',
    await button(page, 'Keep my data').evaluate((element) => element === document.activeElement),
  )
  await page.keyboard.press('Escape')
  check('Escape keeps everything', (await stored(page, 'gonna.real.plans'))?.length === 1)
  await button(page, 'Delete all my data').click()
  await button(page, 'Keep my data').click()
  check('Keep my data keeps everything', (await stored(page, 'gonna.real.plans'))?.length === 1)
  await button(page, 'Delete all my data').click()
  await button(page, 'Delete everything').click()
  await page.locator('.first-run-content').waitFor()
  check('back to the first run', (await count(page, '.first-run-content')) === 1)
  const keys = await page.evaluate(() => Object.keys(localStorage))
  const leftovers = await page.evaluate(() => ({
    plans: JSON.parse(localStorage.getItem('gonna.real.plans') ?? '[]').length,
    commitments: JSON.parse(localStorage.getItem('gonna.real.commitments') ?? '[]').length,
    settings: localStorage.getItem('gonna.real.settings'),
    firstRun: localStorage.getItem('gonna.firstRunDone'),
  }))
  check(
    'real mode is empty',
    leftovers.plans === 0 &&
      leftovers.commitments === 0 &&
      !leftovers.settings?.includes('60') &&
      leftovers.firstRun === null,
    JSON.stringify(leftovers),
  )
  check(
    'the demo’s data is untouched',
    keys.includes('gonna.demo.plans') && keys.includes('gonna.demo.now'),
  )
  // (This page's setup marks the first run done on every load, so it reopens on Home.)
  await page.reload()
  await page.locator('.home-title').waitFor()
  check(
    'still empty after reopening',
    (await count(page, '.plan-row')) === 0 &&
      (await stored(page, 'gonna.real.plans'))?.length === 0,
  )
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 6. The demo's Settings: its own choices, and its reset
{
  console.log('\n== Settings in the demo')
  const { context, page, errors } = await newPage('2026-12-07T09:00')
  await openSettings(page)
  await button(page, 'Try the demo').click()
  await page.locator('.demo-tag').waitFor()
  check('Try the demo from Settings opens the demo', (await count(page, '.demo-tag')) === 1)
  await button(page, 'Settings').click()
  check(
    'no "Delete all my data" in the demo',
    (await button(page, 'Delete all my data').count()) === 0,
  )
  check('no "Try the demo" in the demo', (await button(page, 'Try the demo').count()) === 0)
  await page.getByText('Off', { exact: true }).click()
  check(
    'demo settings are kept apart',
    (await stored(page, 'gonna.demo.settings'))?.checkInLead === null &&
      (await stored(page, 'gonna.real.settings'))?.checkInLead !== null,
  )
  await page.locator('.demo-clock').click()
  check(
    'the demo clock sheet has no reset now',
    (await count(page, '.clock-sheet .text-link')) === 0,
  )
  await button(page, 'Close demo clock').click()
  await page.evaluate(() => localStorage.setItem('gonna.demo.plans', '[]'))
  await page.reload()
  await button(page, 'Settings').click()
  await button(page, 'Reset demo data').click()
  check(
    'Reset demo data brings the seed plans back',
    (await count(page, '.plan-row:has-text("SFMOMA student night")')) === 1,
  )
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} FAILED` : '\nAll settings checks passed')
process.exit(failures ? 1 : 0)
