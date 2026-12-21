// Browser checks for real mode: the first-run screen, demo mode on and off, Home's banner
// for a plan due now, "Did you make it?" after 8 PM (and on the next open after a missed
// evening, once, only for the last 7 days), and no suggestion in the past.
//
//   pnpm dev            # in another terminal
//   node scripts/e2e/real-time.mjs      (or pnpm test:e2e, which runs both suites)
//
// Time is controlled with Playwright's clock (the browser's Date), in America/Los_Angeles.
// "Reopening" the app is a reload; coming back to the foreground is a visibilitychange.
// Env: E2E_BASE_URL (default http://localhost:3000), CHROME_PATH.
import { chromium } from 'playwright-core'
import { serveExternalLocally } from './offline.mjs'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const reel = 'https://www.instagram.com/reel/C8xAbc123/?igsh=xyz'
const zone = 'America/Los_Angeles'
// "YYYY-MM-DDTHH:MM" in Los Angeles (PST in December) as a Date.
const at = (local) => new Date(`${local}:00-08:00`)
const shift = (local, minutes) => {
  const date = new Date(at(local).getTime() + minutes * 60_000)
  const pacific = new Date(date.getTime() - 8 * 60 * 60_000)
  return pacific.toISOString().slice(0, 16)
}

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const text = (page, selector) => page.locator(selector).first().innerText()
const count = (page, selector) => page.locator(selector).count()
const realPlans = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.real.plans') ?? '[]'))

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

// A fresh browser at `local` time. `setUp`: the first run was already answered.
async function newPage(local, { setUp = true } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 950 },
    timezoneId: zone,
  })
  const page = await context.newPage()
  await serveExternalLocally(page)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
  if (setUp) await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
  await page.clock.setFixedTime(at(local))
  return { context, page, errors }
}
// Saves the shared reel at the "When?" suggestion matching `chip` (first if none); returns
// the saved plan's time.
async function savePlan(page, chip) {
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  if (chip) await page.getByRole('button', { name: chip }).click()
  await page.getByRole('button', { name: 'Save the plan' }).click()
  await page.getByRole('button', { name: 'Skip for now' }).click()
  return (await realPlans(page)).at(-1)?.when
}
// Moves the clock and reopens the app.
async function reopenAt(page, local) {
  await page.clock.setFixedTime(at(local))
  await page.goto(base)
  await page.locator('.home-title, .checkin-copy, .first-run-content').first().waitFor()
}

// ---------- 1. A fresh start: empty, first-run screen, demo on and off
{
  console.log('\n== Real mode: first open')
  const { context, page, errors } = await newPage('2026-12-07T09:00', { setUp: false })
  await page.goto(base)
  check('first-run screen', (await text(page, 'h1')) === 'Save the plan, not just the reel.')
  check(
    'two choices',
    (await page.getByRole('button', { name: 'Set up my week' }).count()) === 1 &&
      (await page.getByRole('button', { name: 'Try the demo' }).count()) === 1,
  )
  check('no demo clock in real mode', (await count(page, '.demo-clock')) === 0)
  await page.getByRole('button', { name: 'Set up my week' }).click()
  check(
    'Set up my week opens My week',
    (await text(page, 'h1')) === 'Make space for the things you saved.',
  )
  check('the week starts empty', (await count(page, '.commitment-row')) === 0)
  await page.getByRole('button', { name: 'Go back' }).click()
  check('back to step 1', (await count(page, '.first-run-content')) === 1)
  await page.getByRole('button', { name: 'Skip setup' }).click()
  check('greeting without a name', (await text(page, '.home-title h1')) === 'Good morning.')
  check(
    'no seed plans',
    (await text(page, '.empty-note')) === 'Nothing waiting. Save something worth doing.',
  )
  check('real storage holds no plans', (await realPlans(page)).length === 0)
  await page.reload()
  await page.locator('.home-title').waitFor()
  check('first run only once', (await count(page, '.first-run-content')) === 0)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()

  const fresh = await newPage('2026-12-07T09:00', { setUp: false })
  await fresh.page.goto(base)
  await fresh.page.getByRole('button', { name: 'Try the demo' }).click()
  check(
    'Try the demo: the Demo label',
    (await text(fresh.page, '.demo-tag')).toLowerCase() === 'demo',
  )
  check(
    'the demo clock at Sun, Nov 15, 7 AM',
    (await text(fresh.page, '.demo-clock')).includes('Sun, Nov 15, 7 AM'),
  )
  check(
    'the demo’s seed plans and greeting',
    (await count(fresh.page, '.plan-row:has-text("SFMOMA student night")')) === 1 &&
      (await text(fresh.page, '.home-title h1')) === 'Good morning, Priyanshu.',
  )
  await fresh.page.getByRole('button', { name: 'Exit demo' }).click()
  await fresh.page.locator('.home-title').waitFor()
  check(
    'Exit demo: back to the real, empty app',
    (await count(fresh.page, '.demo-tag')) === 0 &&
      (await count(fresh.page, '.plan-row')) === 0 &&
      (await text(fresh.page, '.home-title h1')) === 'Good morning.',
  )
  check(
    'demo data stays under demo keys',
    await fresh.page.evaluate(
      () =>
        !localStorage.getItem('gonna.real.plans')?.includes('SFMOMA') &&
        !!localStorage.getItem('gonna.demo.plans'),
    ),
  )
  check('no page errors', fresh.errors.length === 0, fresh.errors.join(' | '))
  await fresh.context.close()
}

// ---------- 2. Old data becomes demo data; ?demo=1
{
  console.log('\n== Old keys and ?demo=1')
  const { context, page, errors } = await newPage('2026-12-07T09:00', { setUp: false })
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    localStorage.setItem(
      'gonna.plans',
      JSON.stringify([
        {
          id: 'old',
          title: 'Old plan',
          type: '',
          area: '',
          detail: '',
          when: '2026-11-20T10:00',
          pushCount: 0,
          outcome: 'planned',
          image: '',
          reelUrl: 'https://www.instagram.com/',
          savedAt: '2026-11-15T07:00',
        },
      ]),
    )
  })
  await page.goto(base)
  await page.locator('.first-run-content').waitFor()
  check(
    'old keys moved to the demo keys',
    await page.evaluate(
      () =>
        localStorage.getItem('gonna.plans') === null &&
        JSON.parse(localStorage.getItem('gonna.demo.plans'))[0].id === 'old',
    ),
  )
  check('real mode still starts on the first run', (await count(page, '.first-run-content')) === 1)
  await page.goto(`${base}/?demo=1`)
  await page.locator('.demo-tag').waitFor()
  check(
    '?demo=1 opens the demo, with the old data',
    (await count(page, '.plan-row:has-text("Old plan")')) === 1,
  )
  check('?demo=1 is dropped from the address', !page.url().includes('demo=1'))
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 3. Home's banner for a plan due now
{
  console.log('\n== Banner for a plan due now')
  const { context, page, errors } = await newPage('2026-12-07T09:00')
  const when = await savePlan(page)
  check('saved into the future', !!when && when > '2026-12-07T09:00', when)
  // Reopened 40 minutes before: nothing yet.
  await reopenAt(page, shift(when, -40))
  check('no banner 40 minutes before', (await count(page, '.due-banner')) === 0)
  // Still open, back in the foreground 20 minutes before: the banner appears at once.
  await page.clock.setFixedTime(at(shift(when, -20)))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await page
    .locator('.due-banner')
    .waitFor({ timeout: 3000 })
    .catch(() => {})
  check('banner 20 minutes before, on coming back', (await count(page, '.due-banner')) === 1)
  check(
    'says when it starts',
    (await text(page, '.due-banner .today-top')).includes('Starts in 20 min'),
  )
  check('names the plan', (await text(page, '.due-banner h2')) === 'Instagram reel')
  // Closed and reopened 15 minutes later: still there.
  await reopenAt(page, shift(when, -5))
  check('still there 5 minutes before, after reopening', (await count(page, '.due-banner')) === 1)
  await reopenAt(page, shift(when, 20))
  check(
    'and 20 minutes after it started',
    (await text(page, '.due-banner .today-top')).includes('Started 20 min ago'),
  )
  await page.locator('.due-banner .today-card').click()
  check('tapping it opens the moment card', (await count(page, '.moment-actions')) === 1)
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Not now' }).click()
  check('Not now hides it', (await count(page, '.due-banner')) === 0)
  await reopenAt(page, shift(when, 25))
  check('and it stays hidden', (await count(page, '.due-banner')) === 0)
  await reopenAt(page, shift(when, 31))
  check('no lock screen in real mode', (await count(page, '.lock-screen')) === 0)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 4. "Did you make it?" after 8 PM, and on the next open, once
{
  console.log('\n== Did you make it? (real time)')
  const { context, page, errors } = await newPage('2026-12-07T09:00')
  const when = await savePlan(page)
  const day = when.slice(0, 10)
  await reopenAt(page, `${day}T19:59`)
  check('not before 8 PM', (await count(page, '.checkin-copy')) === 0)
  // The evening was missed: the next morning's open asks.
  await reopenAt(page, shift(`${day}T20:00`, 12 * 60))
  check(
    'asked on the next open',
    (await text(page, '.checkin-copy h1')) === 'Did you make it to the plan from that reel?',
  )
  check(
    'says which day',
    (await text(page, '.checkin-image span')).startsWith('Planned for Monday'),
  )
  await page.getByRole('button', { name: 'Not now' }).click()
  check('Not now: back Home', (await count(page, '.home-title')) === 1)
  await reopenAt(page, shift(`${day}T20:00`, 13 * 60))
  check('asked only once', (await count(page, '.checkin-copy')) === 0)
  check('the plan stays on Home', (await count(page, '.plan-row:has-text("Instagram reel")')) === 1)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()

  // On the evening itself, while the app is open: 8 PM comes and it asks.
  const evening = await newPage('2026-12-07T09:00')
  const plan = await savePlan(evening.page)
  await reopenAt(evening.page, `${plan.slice(0, 10)}T19:59`)
  await evening.page.clock.setFixedTime(at(`${plan.slice(0, 10)}T20:00`))
  await evening.page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await evening.page
    .locator('.checkin-copy')
    .waitFor({ timeout: 3000 })
    .catch(() => {})
  check('asked at 8 PM with the app open', (await count(evening.page, '.checkin-copy')) === 1)
  await evening.page.getByRole('button', { name: 'Yes' }).click()
  check(
    'Yes is recorded',
    (await realPlans(evening.page)).at(-1).outcome === 'went' &&
      (await text(evening.page, '.stat-line')) === 'This month: 1 resolved · 1 went',
  )
  check('no page errors', evening.errors.length === 0, evening.errors.join(' | '))
  await evening.context.close()

  // A plan from more than 7 days ago isn't asked about; it waits on Home.
  const old = await newPage('2026-12-07T09:00')
  const oldWhen = await savePlan(old.page)
  await reopenAt(old.page, shift(oldWhen, 8 * 24 * 60))
  check('older than 7 days: no question', (await count(old.page, '.checkin-copy')) === 0)
  check('still on Home', (await count(old.page, '.plan-row:has-text("Instagram reel")')) === 1)
  check('no page errors', old.errors.length === 0, old.errors.join(' | '))
  await old.context.close()
}

// ---------- 5. No suggestion in the past
{
  console.log('\n== Never a time in the past')
  for (const now of ['2026-12-07T13:37', '2026-12-07T23:30', '2026-12-13T22:45']) {
    const { context, page, errors } = await newPage(now)
    await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
    const chips = await page.locator('.suggestion-chip').allInnerTexts()
    const late = now.endsWith('23:30') || now.endsWith('22:45')
    check(`${now}: three suggestions`, chips.length === 3, chips.join(' | '))
    if (late)
      check(
        `${now}: none for tonight`,
        chips.every((chip) => !chip.startsWith('Today')),
        chips.join(' | '),
      )
    // Save at each suggestion and This weekend: every time is after now.
    const times = []
    // "This weekend" only when there's still a weekend slot (not on a Sunday night).
    const weekend = (await page.getByRole('button', { name: 'This weekend' }).count()) > 0
    const choices = chips.map((chip) => chip.split('\n')[0])
    if (weekend) choices.push('This weekend')
    for (const name of choices) {
      const when = await savePlan(page, name)
      times.push(when)
    }
    check(
      `${now}: every saved time is later`,
      times.every((when) => when > now),
      times.join(', '),
    )
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }
}

await browser.close()
console.log(`\n${failures ? `${failures} FAILED` : 'All real-time checks passed'}`)
process.exit(failures ? 1 : 0)
