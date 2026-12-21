// Browser checks for Phase 3, in real mode: "Add to calendar" on the Saved step and the
// moment card (one tap, one .ics; nothing before the tap), Home's offer after a move (same
// UID, SEQUENCE up, "If your calendar still shows the old time…"), none of it in the demo; /plan/<id>
// (found, not on this phone, leaving the demo); /save?u= with and without a query string;
// and no way to reach "Install the Shortcut" while its link is empty.
//
//   pnpm dev            # in another terminal
//   node scripts/e2e/calendar.mjs      (or pnpm test:e2e, which runs every suite)
//
// Offline (offline.mjs); no API is called. Time is Playwright's clock in Los Angeles.
// Env: E2E_BASE_URL (default http://localhost:3000), CHROME_PATH.
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { serveExternalLocally } from './offline.mjs'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const reel = 'https://www.instagram.com/reel/C8xAbc123/?igsh=MWQ1ZGUxMzBkMA=='
const plainReel = 'https://www.instagram.com/reel/C9yDef456/'
const zone = 'America/Los_Angeles'
// December is PST (UTC-8).
const at = (local) => new Date(`${local}:00-08:00`)
// The .ics UTC stamp for a local time, `minutes` later.
const utc = (local, minutes = 0) =>
  new Date(at(local).getTime() + minutes * 60_000)
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/[-:]/g, '')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const count = (page, selector) => page.locator(selector).count()
const realPlans = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.real.plans') ?? '[]'))
const field = (ics, name) =>
  ics
    .replace(/\r\n /g, '')
    .split('\r\n')
    .find((line) => line.startsWith(`${name}:`))
    ?.slice(name.length + 1)
const height = async (locator) => (await locator.boundingBox())?.height ?? 0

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

// A fresh browser at `local` time. `setUp`: the first run was already answered. `init`
// runs before the app (to seed storage).
async function newPage(local, { setUp = true, init } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1100, height: 950 },
    timezoneId: zone,
    acceptDownloads: true,
  })
  const page = await context.newPage()
  await serveExternalLocally(page)
  const errors = []
  const downloads = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
  page.on('download', (download) => downloads.push(download))
  if (setUp) await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
  if (init) await page.addInitScript(init.fn, init.arg)
  await page.clock.setFixedTime(at(local))
  return { context, page, errors, downloads }
}
// Taps a calendar button and returns the downloaded file's name and text.
async function tapCalendar(page, button) {
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 5000 }),
    button.click(),
  ])
  return { name: download.suggestedFilename(), ics: await readFile(await download.path(), 'utf8') }
}
const calendarButton = (page, name = 'Add to calendar') =>
  page.getByRole('button', { name, exact: true })

// ---------- 1. Saved step: one tap, one file
{
  console.log('\n== Add to calendar on the Saved step')
  const { context, page, errors, downloads } = await newPage('2026-12-07T09:00')
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  check(
    '/save?u= with a query string reaches "When?"',
    (await page.locator('h1').first().innerText()) === 'When do you want to go?',
  )
  await page.getByRole('button', { name: 'Save the plan' }).click()
  const plan = (await realPlans(page)).at(-1)
  check('keeps the link with its query string', plan?.reelUrl === reel, plan?.reelUrl)
  const button = calendarButton(page)
  check('offered on the Saved step', (await button.count()) === 1)
  check('at least 44px tall', (await height(button)) >= 44, String(await height(button)))
  check('nothing downloaded before the tap', downloads.length === 0)
  check('not added before the tap', !plan?.calendarAddedFor)
  const { name, ics } = await tapCalendar(page, button)
  check('one .ics file', name === 'gonna-instagram-reel.ics', name)
  check(
    'no name yet: "Instagram reel", not "Saved reel"',
    field(ics, 'SUMMARY') === 'Instagram reel',
    field(ics, 'SUMMARY'),
  )
  check(
    'starts at the plan’s time, in UTC',
    field(ics, 'DTSTART') === utc(plan.when),
    field(ics, 'DTSTART'),
  )
  check('90 minutes long', field(ics, 'DTEND') === utc(plan.when, 90), field(ics, 'DTEND'))
  check('alarm 30 minutes before', field(ics, 'TRIGGER') === '-PT30M')
  check('stable UID from the plan', field(ics, 'UID') === `${plan.id}@gonna`, field(ics, 'UID'))
  check('SEQUENCE 0', field(ics, 'SEQUENCE') === '0')
  check('reel link in the notes', field(ics, 'DESCRIPTION')?.includes(`Reel: ${reel}`))
  check(
    'link back to the plan on this address',
    field(ics, 'URL') === `${base}/plan/${plan.id}`,
    field(ics, 'URL'),
  )
  check(
    'says the file is ready',
    (await page.locator('.toast').innerText()).includes('Calendar file ready.'),
  )
  check(
    'recorded as added for this time',
    (await realPlans(page)).at(-1)?.calendarAddedFor === plan.when,
  )
  check('exactly one download', downloads.length === 1)

  // Named afterwards: Home offers to update the event (same UID, SEQUENCE 1).
  await page.getByRole('textbox', { name: 'What is it?' }).fill('Butter & Crumble')
  await page.getByRole('button', { name: 'Save name' }).click()
  check(
    'a new name raises the sequence',
    (await realPlans(page)).at(-1)?.calendarSequence === 1,
    String((await realPlans(page)).at(-1)?.calendarSequence),
  )
  const nameCard = await page.locator('.calendar-update').innerText()
  check('Home says it has a new name', nameCard.startsWith('Butter & Crumble has a new name'))
  check(
    'and to delete the old event if it’s still there',
    nameCard.includes('If your calendar still shows the old name, delete that one.'),
  )
  const update = await tapCalendar(page, calendarButton(page, 'Update the calendar event'))
  check('the update carries the name', field(update.ics, 'SUMMARY') === 'Butter & Crumble')
  check('same UID after the rename', field(update.ics, 'UID') === field(ics, 'UID'))
  check('SEQUENCE 1 after the rename', field(update.ics, 'SEQUENCE') === '1')
  check('then the offer goes away', (await count(page, '.calendar-update')) === 0)

  // Then moved: the new file carries the name, same UID, SEQUENCE 2.
  await page.locator('.plan-row').first().click()
  await page.getByRole('button', { name: 'Next week' }).click()
  const renamed = await tapCalendar(page, calendarButton(page, 'Add the new time'))
  check(
    'the new file carries the name',
    field(renamed.ics, 'SUMMARY') === 'Butter & Crumble',
    field(renamed.ics, 'SUMMARY'),
  )
  check('and the alarm shows it', renamed.ics.includes('DESCRIPTION:Butter & Crumble'))
  check('same UID after the rename and move', field(renamed.ics, 'UID') === field(ics, 'UID'))
  check('SEQUENCE 2', field(renamed.ics, 'SEQUENCE') === '2', field(renamed.ics, 'SEQUENCE'))
  check('named file', renamed.name === 'gonna-butter-crumble.ics', renamed.name)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 2. Moment card, a move, and Home's offer of the new time
{
  console.log('\n== Moment card and moves')
  const { context, page, errors, downloads } = await newPage('2026-12-07T09:00')
  await page.goto(`${base}/save?u=${encodeURIComponent(plainReel)}`)
  check(
    '/save?u= without a query string reaches "When?"',
    (await page.locator('h1').first().innerText()) === 'When do you want to go?',
  )
  await page.getByRole('button', { name: 'Save the plan' }).click()
  check('keeps the plain link', (await realPlans(page)).at(-1)?.reelUrl === plainReel)
  await page.getByRole('button', { name: 'Skip for now' }).click()
  check(
    'no calendar offer on Home before anything moved',
    (await count(page, '.calendar-update')) === 0,
  )
  await page.locator('.plan-row').first().click()
  const onCard = calendarButton(page)
  check('offered on the moment card', (await onCard.count()) === 1)
  check(
    'at least 44px tall on the card',
    (await height(onCard)) >= 44,
    String(await height(onCard)),
  )
  const first = await tapCalendar(page, onCard)
  const added = (await realPlans(page)).at(-1)

  // Moved without adding the new time: Home says so.
  await page.getByRole('button', { name: 'Next week' }).click()
  const moved = (await realPlans(page)).at(-1)
  check('a move raises the sequence', moved.calendarSequence === 1, String(moved.calendarSequence))
  check('Home offers the new time', (await count(page, '.calendar-update')) === 1)
  const card = await page.locator('.calendar-update').innerText()
  check(
    'says to delete the old event',
    card.includes('If your calendar still shows the old time, delete that one.'),
  )
  check('nothing downloaded by the move itself', downloads.length === 1)
  await page.locator('.plan-row').first().click()
  check(
    'the card offers the new time too',
    (await calendarButton(page, 'Add the new time to my calendar').count()) === 1 &&
      (await page.locator('.calendar-note').innerText()).includes(
        'If your calendar still shows the old time, delete that one.',
      ),
  )
  await page.getByRole('button', { name: 'Close' }).click()
  await page.locator('.calendar-update').getByRole('button', { name: 'Not now' }).click()
  check('Not now hides the offer', (await count(page, '.calendar-update')) === 0)
  await page.reload()
  await page.locator('.home-title').waitFor()
  check('and it stays hidden', (await count(page, '.calendar-update')) === 0)

  // Moved again: offered again; adding it keeps the UID and sends SEQUENCE 2.
  await page.locator('.plan-row').first().click()
  await page.getByRole('button', { name: 'Next week' }).click()
  check('offered again after another move', (await count(page, '.calendar-update')) === 1)
  const again = await tapCalendar(page, calendarButton(page, 'Add the new time'))
  const latest = (await realPlans(page)).at(-1)
  check('same UID as the first file', field(again.ics, 'UID') === field(first.ics, 'UID'))
  check('SEQUENCE 2', field(again.ics, 'SEQUENCE') === '2', field(again.ics, 'SEQUENCE'))
  check(
    'the new time',
    field(again.ics, 'DTSTART') === utc(latest.when) && latest.when !== added.when,
  )
  check('the offer goes away', (await count(page, '.calendar-update')) === 0)
  await page.locator('.plan-row').first().click()
  check('the card is back to "Add to calendar"', (await calendarButton(page).count()) === 1)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 3. The demo has no calendar
{
  console.log('\n== Demo mode')
  const { context, page, errors } = await newPage('2026-12-07T09:00', {
    init: { fn: () => localStorage.setItem('gonna.mode', 'demo'), arg: undefined },
  })
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await page.getByRole('button', { name: 'Save the plan' }).click()
  check('no calendar on the demo’s Saved step', (await calendarButton(page).count()) === 0)
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await page.locator('.plan-row').first().click()
  check('none on the demo’s moment card', (await count(page, '.calendar-link')) === 0)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 4. /plan/<id>
const storedPlan = {
  id: 'reel-test-42',
  title: 'Taco spot',
  type: 'Restaurant',
  area: 'Mission',
  detail: '',
  when: '2026-12-09T18:00',
  pushCount: 0,
  outcome: 'planned',
  image: '',
  reelUrl: reel,
  savedAt: '2026-12-06T10:00',
}
const seed = (mode) => ({
  fn: ([plans, mode]) => {
    localStorage.setItem('gonna.real.plans', plans)
    if (mode) localStorage.setItem('gonna.mode', mode)
  },
  arg: [JSON.stringify([storedPlan]), mode],
})
{
  console.log('\n== /plan/<id>')
  const found = await newPage('2026-12-07T09:00', { setUp: false, init: seed() })
  await found.page.goto(`${base}/plan/${storedPlan.id}`)
  await found.page.locator('.moment-copy h1').waitFor()
  check(
    'opens that plan’s moment card',
    (await found.page.locator('.moment-copy h1').innerText()) === 'Taco spot',
  )
  check('no first-run screen in the way', (await count(found.page, '.first-run-content')) === 0)
  check('the address goes back to /', new URL(found.page.url()).pathname === '/')
  check('no page errors', found.errors.length === 0, found.errors.join(' | '))
  await found.context.close()

  const missing = await newPage('2026-12-07T09:00', { setUp: false })
  await missing.page.goto(`${base}/plan/reel-not-here`)
  await missing.page.locator('.plan-missing-content').waitFor()
  check(
    'a plan this browser doesn’t have',
    (await missing.page.locator('h1').innerText()) === 'This plan isn’t on this phone.',
  )
  await missing.page.getByRole('button', { name: 'Go to Home' }).click()
  check(
    'Go to Home: the first run, when nothing is set up',
    (await count(missing.page, '.first-run-content')) === 1,
  )
  check('no page errors', missing.errors.length === 0, missing.errors.join(' | '))
  await missing.context.close()

  const fromDemo = await newPage('2026-12-07T09:00', { init: seed('demo') })
  await fromDemo.page.goto(`${base}/plan/${storedPlan.id}`)
  await fromDemo.page.locator('.moment-copy h1').waitFor()
  check(
    'from the demo: opens the real plan',
    (await fromDemo.page.locator('.moment-copy h1').innerText()) === 'Taco spot',
  )
  check(
    'and leaves the demo',
    (await fromDemo.page.evaluate(() => localStorage.getItem('gonna.mode'))) === 'real' &&
      (await count(fromDemo.page, '.demo-clock')) === 0,
  )
  check('no page errors', fromDemo.errors.length === 0, fromDemo.errors.join(' | '))
  await fromDemo.context.close()
}

// ---------- 5. "Install the Shortcut" can't be reached while its link is empty
{
  console.log('\n== iOS Shortcut, link not set')
  const { context, page, errors } = await newPage('2026-12-07T09:00', { setUp: false })
  await page.goto(base)
  const shortcut = () => page.getByRole('button', { name: /Shortcut/ })
  check('not on the first-run screen', (await shortcut().count()) === 0)
  await page.getByRole('button', { name: 'Skip setup' }).click()
  check('not on Home', (await shortcut().count()) === 0)
  check('no "coming soon" anywhere', !/coming soon/i.test(await page.locator('body').innerText()))
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

await browser.close()
console.log(failures ? `\n${failures} FAILED` : '\nAll calendar checks passed')
process.exit(failures ? 1 : 0)
