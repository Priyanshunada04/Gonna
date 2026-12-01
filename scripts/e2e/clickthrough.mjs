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
import { mkdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { myWeekReply, myWeekText } from '../../src/lib/my-week.ts'
import { serveExternalLocally } from './offline.mjs'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const outDir = path.resolve(process.env.E2E_SCREENSHOTS || 'test-results/e2e')
const reel = 'https://www.instagram.com/reel/C8xAbc123/?igsh=xyz'
const analysis = (hours = '8 AM–5 PM') => ({
  name: { value: 'Tartine Manufactory', source: 'Tartine Manufactory', confidence: 0.92 },
  // `type` is a category, not copied text; the source quote is the evidence.
  type: { value: 'bakery', source: 'Fresh croissants daily', confidence: 0.9 },
  area: { value: 'Mission', source: 'Mission District', confidence: 0.8 },
  hours: { value: hours, source: hours, confidence: 0.7 },
  cost: { value: '$$', source: '$$', confidence: 0.6 },
  dates: { value: '', source: '', confidence: 0 },
})
// The three suggestions for the seed week at the start of the demo.
const seedSuggestions = [
  'Today 8 AM · free until 1 PM',
  'Tomorrow 8 AM · free until 10 AM',
  'Tue 10:30 AM · free until 12:30 PM',
]

let failures = 0
let shot = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const snap = (page, name) =>
  page.screenshot({ path: path.join(outDir, `${String(++shot).padStart(2, '0')}-${name}.png`) })
const text = (page, selector) => page.locator(selector).first().innerText()
const hasNotification = async (page) => (await page.locator('.notification').count()) > 0
// On Home: the greeting and "Coming up" list, and neither the moment card nor the lock screen.
const onHome = async (page) =>
  (await page.locator('.home-title h1').count()) === 1 &&
  (await page.locator('.coming-up:not(.someday)').count()) === 1 &&
  (await page.locator('.moment-screen').count()) === 0 &&
  (await page.locator('.lock-screen').count()) === 0
// Sets the demo clock through its sheet, like a person would.
async function setClock(page, value) {
  await page.locator('.demo-clock').click()
  await page.fill('.clock-sheet input[type=datetime-local]', value)
  await page.getByRole('button', { name: 'Set demo time' }).click()
}
const homeRowTime = (page, title) =>
  page.locator('.coming-up:not(.someday) .plan-row', { hasText: title }).locator('em').innerText()
const momentWhen = (page) => page.locator('.moment-meta span').first().locator('b').innerText()
const chips = async (page) =>
  (await page.locator('.suggestion-chip').allInnerTexts()).map((chip) =>
    chip.replace(/\n+/g, ' · '),
  )
const statLine = (page) => text(page, '.stat-line')
// The one toast (confirmation or Undo); '' when there's none.
const toastText = async (page) =>
  (await page.locator('.toast > span').count()) ? text(page, '.toast > span') : ''
// Every picture is a screenshot thumbnail or one of the seed plans' photos.
const seedPhotos = ['photo-1784588546615', 'photo-1704243439933']
const onlyOwnPictures = (page) =>
  page.evaluate(
    (allowed) =>
      [...document.querySelectorAll('img')].every(
        ({ src }) => src.startsWith('data:image/') || allowed.some((id) => src.includes(id)),
      ),
    seedPhotos,
  )
const storedPlanById = (page, id) =>
  page.evaluate(
    (planId) => JSON.parse(localStorage.getItem('gonna.demo.plans')).find(({ id }) => id === planId),
    id,
  )
const lastPlan = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.demo.plans')).at(-1))

async function saveViaLink(page, chip) {
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  if (chip) await page.getByRole('button', { name: chip }).click()
  await page.getByRole('button', { name: 'Save the plan' }).click()
}
async function addScreenshot(page) {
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

const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH, headless: true }
    : { channel: 'chrome', headless: true },
)

async function newPage({ clipboard = true, hours } = {}) {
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

// ---------- 1. In-app: Home → Save a reel → paste link → free time → screenshot details
{
  console.log('\n== In-app "Save a reel" (paste link, free time, screenshot details)')
  const { context, page, errors } = await newPage()
  await page.goto(base)
  await page.getByRole('button', { name: 'Save a reel' }).click()
  check('headline kept', (await text(page, 'h1')) === 'Turn a save into a plan.')
  check(
    'helper text',
    (await text(page, '.intro')) === 'Paste the reel link from Instagram (Share → Copy link).',
  )
  check(
    'no screenshot upload on this screen',
    (await page.locator('input[type=file]').count()) === 0,
  )
  const continueBtn = page.getByRole('button', { name: 'Continue' })
  check('Continue disabled with no link', await continueBtn.isDisabled())
  await snap(page, 'link-screen-empty')

  await page.fill('#reel-link', 'not a link')
  check('Continue disabled for invalid text', await continueBtn.isDisabled())
  check(
    'invalid note says what to do',
    (await text(page, '#reel-link-note')) ===
      'That isn’t a link yet. In Instagram, tap Share → Copy link, then Paste.',
  )
  check(
    'and Continue says why it’s disabled',
    (await text(page, '#continue-hint')) === 'Paste a reel link to continue.',
  )

  await page.fill('#reel-link', '')
  await page.evaluate((value) => navigator.clipboard.writeText(value), reel)
  await page.getByRole('button', { name: 'Paste' }).click()
  // The clipboard read is async; wait for it to land.
  await page
    .waitForFunction((value) => document.querySelector('#reel-link')?.value === value, reel, {
      timeout: 3000,
    })
    .catch(() => {})
  check('Paste fills field from clipboard', (await page.inputValue('#reel-link')) === reel)
  check('Continue enabled for valid link', await continueBtn.isEnabled())
  await continueBtn.click()

  check('goes to "When do you want to go?"', (await text(page, 'h1')) === 'When do you want to go?')
  const suggested = await chips(page)
  check(
    'three free-time suggestions from My week',
    JSON.stringify(suggested) === JSON.stringify(seedSuggestions),
    suggested.join(' | '),
  )
  check(
    'This weekend and Someday kept',
    (await page.getByRole('button', { name: 'This weekend' }).count()) === 1 &&
      (await page.getByRole('button', { name: 'Someday' }).count()) === 1,
  )
  await snap(page, 'when-screen-in-app')

  // Back keeps the link; Continue again.
  await page.getByRole('button', { name: 'Go back' }).click()
  check('back to link screen keeps link', (await page.inputValue('#reel-link')) === reel)
  await continueBtn.click()

  await page.getByRole('button', { name: /Tue 10:30 AM/ }).click()
  check(
    'hint spells out the choice',
    (await text(page, '.when-hint')) === 'Tue, Nov 17, 10:30 AM · free until 12:30 PM',
    await text(page, '.when-hint'),
  )
  await page.getByRole('button', { name: 'Save the plan' }).click()
  check('no notification after saving', !(await hasNotification(page)))
  check(
    'save confirmation with check-in time',
    (await text(page, '.saved-note')) ===
      'Saved for Tue, Nov 17, 10:30 AM. I’ll check in at 10 AM.',
    await text(page, '.saved-note'),
  )
  check('details step offered', (await text(page, 'h1')) === 'Want Gonna to fill in the details?')
  const savedNow = await lastPlan(page)
  check(
    'plan saved into the free window',
    savedNow?.title === 'Saved reel' &&
      savedNow?.when === '2026-11-17T10:30' &&
      savedNow?.freeUntil === '12:30',
    JSON.stringify({ when: savedNow?.when, freeUntil: savedNow?.freeUntil }),
  )
  await snap(page, 'details-step')

  await addScreenshot(page)
  check(
    'confirm prefilled from analysis',
    (await page.inputValue('input[aria-label=Name]')) === 'Tartine Manufactory',
  )
  check('type shown as a category', (await page.inputValue('input[aria-label=Type]')) === 'Bakery')
  await snap(page, 'confirm-details')
  await page.getByRole('button', { name: 'Save details' }).click()

  // Tue 10:30 AM fits a bakery open 8–5: no "Move to …?" prompt.
  check('fitting time: no reschedule prompt', (await page.getByText('Keep my time').count()) === 0)
  check('"Save details" returns to Home (not the moment card)', await onHome(page))
  check(
    'home row meta from details',
    (await page
      .locator('.plan-row', { hasText: 'Tartine Manufactory' })
      .locator('small')
      .innerText()) === 'Bakery · Mission',
  )

  const stored = await page.evaluate(async () => {
    const plan = JSON.parse(localStorage.getItem('gonna.demo.plans')).at(-1)
    const image = new Image()
    image.src = plan.image
    await image.decode().catch(() => {})
    const base64 = plan.image.split(',')[1] ?? ''
    return {
      prefix: plan.image.slice(0, 23),
      bytes: Math.floor((base64.length * 3) / 4),
      width: image.naturalWidth,
      hours: plan.hours,
    }
  })
  check('thumbnail is a JPEG data URL', stored.prefix === 'data:image/jpeg;base64,', stored.prefix)
  check('thumbnail ≤ 60 KB', stored.bytes <= 60 * 1024, `${(stored.bytes / 1024).toFixed(1)} KB`)
  check('thumbnail ~400px wide', stored.width > 0 && stored.width <= 400, `${stored.width}px`)
  check('opening hours kept with the plan', stored.hours === '8 AM–5 PM', stored.hours)

  // The notification only comes in the 30 minutes before the plan.
  await setClock(page, '2026-11-17T09:30')
  check('no notification 60 min before', !(await hasNotification(page)))
  await setClock(page, '2026-11-17T10:10')
  check(
    'notification 20 min before: title',
    (await text(page, '.notification h2')) === 'Tartine Manufactory this morning?',
    await text(page, '.notification h2'),
  )
  check(
    'notification body',
    (await text(page, '.notification p')) ===
      'You saved this Sunday · Mission · you’re free until 12:30 PM',
    await text(page, '.notification p'),
  )
  await snap(page, 'notification-detailed')

  await page.locator('.notification').click()
  check(
    'moment card shows thumbnail',
    (await page.locator('.moment-image img').getAttribute('src'))?.startsWith('data:image/jpeg'),
  )
  check(
    'moment links to reel',
    (await page.getByRole('link', { name: /Open original reel/ }).getAttribute('href')) === reel,
  )

  // "Next week": the first free window that fits, at least 7 days later; Home says when.
  const before = await momentWhen(page)
  check('moment WHEN before push', before === 'Tue, Nov 17, 10:30 AM', before)
  await page.getByRole('button', { name: 'Next week' }).click()
  check(
    'Home says where the plan moved',
    (await toastText(page)) === 'Moved Tartine Manufactory to Tue, Nov 24, 10:30 AM.',
    await toastText(page),
  )
  const rowAfter = await homeRowTime(page, 'Tartine Manufactory')
  check('Home row shows the new date', rowAfter === 'Tue, Nov 24, 10:30 AM', rowAfter)
  await snap(page, 'home-after-push')
  await page.locator('.plan-row', { hasText: 'Tartine Manufactory' }).click()
  check('moment card matches Home after push', (await momentWhen(page)) === rowAfter)
  await page.getByRole('button', { name: 'Close' }).click()
  check('never more than one toast', (await page.locator('.toast').count()) <= 1)
  check('pictures are only thumbnails or seed photos', await onlyOwnPictures(page))

  // 8 PM on the plan's day: "Did you make it?", with the plan's own thumbnail.
  await setClock(page, '2026-11-24T20:00')
  check(
    'check-in at 8 PM on the plan’s day',
    (await text(page, '.checkin-copy h1')) === 'Did you make it to Tartine Manufactory?',
    await text(page, '.checkin-copy h1'),
  )
  check(
    'check-in shows the plan’s thumbnail',
    (await page.locator('.checkin-image img').getAttribute('src'))?.startsWith('data:image/jpeg'),
  )
  check(
    'says when it was planned',
    (await text(page, '.checkin-image span')) === 'Planned for this morning',
  )
  await snap(page, 'checkin-thumbnail')
  await page.getByRole('button', { name: 'Yes' }).click()
  check('Yes returns to Home', await onHome(page))
  check(
    'Yes counts as went',
    (await statLine(page)) === 'This month: 1 resolved · 1 went',
    await statLine(page),
  )
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 2. Details that clash with the chosen time: "closes at …. Move to …?"
{
  console.log('\n== Clashing details (Move / Keep my time)')
  const { context, page, errors } = await newPage({ hours: '7 AM–10 AM' })
  // Tuesday 10:30 AM is after a 10 AM closing.
  await saveViaLink(page, /Tue 10:30 AM/)
  await addScreenshot(page)
  await page.getByRole('button', { name: 'Save details' }).click()
  check(
    'clash headline',
    (await text(page, 'h1')) === 'Tartine Manufactory closes at 10 AM.',
    await text(page, 'h1'),
  )
  check(
    'offers the best fitting time',
    (await text(page, '.reschedule-question')) === 'Move to Today 8 AM?',
    await text(page, '.reschedule-question'),
  )
  await snap(page, 'reschedule-prompt')
  await page.getByRole('button', { name: 'Move', exact: true }).click()
  check('"Move" returns to Home', await onHome(page))
  check(
    'Home says where it moved',
    (await toastText(page)) === 'Moved Tartine Manufactory to Sun, Nov 15, 8 AM.',
    await toastText(page),
  )

  // Same again, but keep the time.
  await saveViaLink(page, /Tue 10:30 AM/)
  await addScreenshot(page)
  await page.getByRole('button', { name: 'Save details' }).click()
  check(
    'clash prompt shown again',
    (await text(page, 'h1')) === 'Tartine Manufactory closes at 10 AM.',
  )
  await page.getByRole('button', { name: 'Keep my time' }).click()
  check('"Keep my time" returns to Home', await onHome(page))
  check(
    'and confirms the time',
    (await toastText(page)) === 'Saved for Tue, Nov 17, 10:30 AM.',
    await toastText(page),
  )
  const kept = await lastPlan(page)
  check('time kept', kept.when === '2026-11-17T10:30', kept.when)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 3. /save?u= → default suggestion → skip
{
  console.log('\n== /save?u= (skip details)')
  const { context, page, errors } = await newPage()
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  check(
    'opens on "When do you want to go?"',
    (await text(page, 'h1')) === 'When do you want to go?',
  )
  check(
    'same suggestions as in-app',
    JSON.stringify(await chips(page)) === JSON.stringify(seedSuggestions),
  )
  await page.getByRole('button', { name: 'This weekend' }).click()
  check(
    'This weekend on a Sunday is today',
    (await text(page, '.when-hint')) === 'Sun, Nov 15, 8 AM · free until 1 PM',
    await text(page, '.when-hint'),
  )
  await page.getByRole('button', { name: /Today 8 AM/ }).click()
  await snap(page, 'when-screen-shared')
  await page.getByRole('button', { name: 'Save the plan' }).click()
  check(
    'save confirmation',
    (await text(page, '.saved-note')) === 'Saved for Sun, Nov 15, 8 AM. I’ll check in at 7:30 AM.',
    await text(page, '.saved-note'),
  )
  check(
    '?u= dropped from the URL',
    new URL(page.url()).pathname === '/' && !page.url().includes('u='),
  )
  await page.getByRole('button', { name: 'Skip for now' }).click()
  check('"Skip for now" returns to Home (not the moment card)', await onHome(page))
  await setClock(page, '2026-11-15T07:40')
  check(
    'notification title (no details)',
    (await text(page, '.notification h2')) === 'Saved reel this morning?',
    await text(page, '.notification h2'),
  )
  check(
    'notification body leaves out unknown area',
    (await text(page, '.notification p')) === 'You saved this today · you’re free until 1 PM',
    await text(page, '.notification p'),
  )
  await snap(page, 'notification-undetailed')
  await page.locator('.notification').click()
  check(
    'moment placeholder links to reel',
    (await page.locator('a.moment-image.no-image').getAttribute('href')) === reel,
  )
  check('moment shows FREE UNTIL 1 PM', (await text(page, '.moment-meta')).includes('1 PM'))
  await page.getByRole('button', { name: 'Close' }).click()
  const row = page.locator('.plan-row', { hasText: 'Saved reel' })
  check('home row with link icon', (await row.locator('.plan-placeholder').count()) === 1)
  check('home row meta', (await row.locator('small').innerText()) === 'Reel from instagram.com')
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 4. Someday: no date, no check-in, no notification
{
  console.log('\n== Someday')
  const { context, page, errors } = await newPage()
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await page.getByRole('button', { name: 'Someday' }).click()
  check(
    'hint explains Someday',
    (await text(page, '.when-hint')) ===
      'No date, so no check-ins. It waits under Someday on Home.',
  )
  await page.getByRole('button', { name: 'Save the plan' }).click()
  check(
    'confirmation without a time',
    (await text(page, '.saved-note')) === 'Saved for someday. No date, so no check-ins.',
    await text(page, '.saved-note'),
  )
  check('stored with no date', (await lastPlan(page)).when === null)
  await page.getByRole('button', { name: 'Skip for now' }).click()
  check('back on Home', await onHome(page))
  check(
    'listed under Someday, not Coming up',
    (await page.locator('.coming-up.someday .plan-row', { hasText: 'Saved reel' }).count()) === 1 &&
      (await page
        .locator('.coming-up:not(.someday) .plan-row', { hasText: 'Saved reel' })
        .count()) === 0,
  )
  await snap(page, 'home-someday')
  for (const time of ['2026-11-15T10:10', '2026-11-16T09:00', '2026-11-20T18:00']) {
    await setClock(page, time)
    check(`no notification at ${time}`, !(await hasNotification(page)))
  }
  await page.locator('.coming-up.someday .plan-row').click()
  check('moment card says Someday', (await momentWhen(page)) === 'Someday')
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 5. /save?u= → name it; back from the when screen
{
  console.log('\n== /save?u= (name it; back navigation)')
  const { context, page, errors } = await newPage()
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await page.getByRole('button', { name: 'Go back' }).click()
  check('back opens link screen, prefilled', (await page.inputValue('#reel-link')) === reel)
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Save the plan' }).click()
  await page.getByRole('button', { name: /Name it in a few words/ }).click()
  const nameField = await page.locator('.name-form input').evaluate((input) => ({
    autocomplete: input.getAttribute('autocomplete'),
    autocorrect: input.getAttribute('autocorrect'),
    name: input.name,
    id: input.id,
  }))
  check(
    'name field opts out of contact autofill',
    nameField.autocomplete === 'off' &&
      nameField.autocorrect === 'off' &&
      !/name/i.test(`${nameField.name} ${nameField.id}`),
    JSON.stringify(nameField),
  )
  await page.fill('.name-form input', 'Taco spot in the Mission')
  await page.getByRole('button', { name: 'Save name' }).click()
  check('"Save name" returns to Home (not the moment card)', await onHome(page))
  check(
    'home lists the named plan',
    (await page.locator('.plan-row', { hasText: 'Taco spot in the Mission' }).count()) === 1,
  )
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 6. "Next week" on a plan that has already passed
{
  console.log('\n== Next week on a past plan')
  const { context, page, errors } = await newPage()
  await page.goto(base)
  await setClock(page, '2026-12-10T09:00')
  check('no notification when nothing is due', !(await hasNotification(page)))
  await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
  check('moment WHEN before push', (await momentWhen(page)) === 'Thu, Nov 19, 6 PM')
  await page.getByRole('button', { name: 'Next week' }).click()
  const row = await homeRowTime(page, 'SFMOMA student night')
  // Event → evenings; Thu Dec 17 is free after the 12:30–2 PM calc class.
  check('pushed a week past now, into a free evening', row === 'Thu, Dec 17, 5 PM', row)
  await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
  check('moment card matches Home', (await momentWhen(page)) === row)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 7. Edge cases: bad ?u=, clipboard blocked
{
  console.log('\n== Edge cases')
  const { context, page, errors } = await newPage({ clipboard: false })
  await page.goto(`${base}/save?u=${encodeURIComponent('javascript:alert(1)')}`)
  check('unsafe ?u= falls back to empty link screen', (await page.inputValue('#reel-link')) === '')
  await page.getByRole('button', { name: 'Paste' }).click()
  await page.waitForTimeout(300)
  check(
    'blocked clipboard shows a hint',
    (await text(page, '#reel-link-note')).includes('Couldn’t read the clipboard'),
  )
  await page.fill('#reel-link', 'instagram.com/reel/XYZ')
  check(
    'bare link without https is accepted',
    await page.getByRole('button', { name: 'Continue' }).isEnabled(),
  )
  await page.press('#reel-link', 'Enter')
  check('Enter submits to the when screen', (await text(page, 'h1')) === 'When do you want to go?')
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 8. My week: tell it your week (parse-week mocked), answer, Looks right, clashes
const answer = (label, set = {}) => ({
  label,
  title: '',
  type: '',
  start: '',
  end: '',
  days: [],
  skip: [],
  remove: false,
  ...set,
})
const update = (reply) => ({
  mode: 'update',
  commitments: [],
  remove: [],
  change: [],
  question: null,
  ...reply,
})
// Answers POST /api/parse-week with `reply` (or a status), keeping each request body.
async function mockWeek(page, reply, status = 200) {
  const requests = []
  await page.route('**/api/parse-week', (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(status === 200 ? reply : { error: 'The week could not be read.' }),
    })
  })
  return requests
}
async function openMyWeek(page) {
  await page.goto(base)
  await page.getByRole('button', { name: 'My week', exact: true }).click()
}
// Voice is first; typing is behind "or type it instead" (or shown directly without voice).
async function tellWeek(page, words) {
  if (!(await page.locator('#week-text').count()))
    await page.getByRole('button', { name: 'or type it instead' }).click()
  await page.fill('#week-text', words)
  await page.getByRole('button', { name: 'Read my week' }).click()
  // Wait for the reply: the draft, or the error note.
  await page.waitForFunction(
    () =>
      document.querySelector('.week-draft') ||
      document.querySelector('#week-text-note')?.textContent,
  )
}
const looksRight = (page) => page.getByRole('button', { name: 'Looks right' })
const rowText = (page, title) =>
  page.locator('.commitment-row', { hasText: title }).first().locator('small').innerText()
const storedWeek = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.demo.commitments')))
const storedPlan = (page, id) =>
  page.evaluate(
    (planId) => JSON.parse(localStorage.getItem('gonna.demo.plans')).find(({ id }) => id === planId),
    id,
  )

{
  console.log('\n== My week: your whole week')
  const { context, page, errors } = await newPage()
  const requests = await mockWeek(page, myWeekReply)
  await openMyWeek(page)
  check(
    'asks for your week',
    (await text(page, '.week-intro .intro')) ===
      'Tell me your week, the way you’d say it to a friend.',
  )
  check(
    'Read my week disabled when empty, and says why',
    (await page.getByRole('button', { name: 'Read my week' }).isDisabled()) &&
      (await text(page, '#read-hint')) === 'Say or type your week first.',
  )
  check(
    'hint for a week that exists',
    // A word joiner keeps "2–4" on one line.
    (await text(page, '#week-hint')).replace(/\u2060/g, '') ===
      'Tell me what changed, e.g. Midterm Thursday 2–4',
  )
  await snap(page, 'my-week')
  await tellWeek(page, myWeekText)
  check('heading', (await text(page, 'h1')) === 'Here’s what I heard.', await text(page, 'h1'))
  check(
    'sends the text, the demo date and the current week',
    requests[0]?.text === myWeekText &&
      requests[0]?.today === '2026-11-15' &&
      requests[0]?.current.length === 11,
    JSON.stringify({ today: requests[0]?.today, current: requests[0]?.current.length }),
  )
  const events = await page.locator('.week-grid.drawn .event').count()
  check('grid drawn from the reply (16 day slots)', events === 16, String(events))
  check('one question', (await text(page, '.clarify-card h3')) === myWeekReply.question.text)
  check('three answers', (await page.locator('.clarify-card .chip').count()) === 3)
  check(
    'asked-about row highlighted',
    (await page.locator('.commitment-row.is-changed b').allInnerTexts()).join() === 'Busy',
  )
  check('a label question doesn’t block Looks right', await looksRight(page).isEnabled())
  await page.getByRole('button', { name: 'Class', exact: true }).click()
  check(
    'answer applied to the Wednesday block',
    (await page.locator('.commitment-row.is-changed b').innerText()) === 'Class' &&
      (await page.locator('.commitment-row.is-changed small').innerText()) ===
        'Wed · 1:00 PM–3:00 PM',
  )
  await snap(page, 'week-heard')
  await looksRight(page).click()
  check('back on My week', (await text(page, 'h1')) === 'Make space for the things you saved.')
  check('confirms', (await toastText(page)) === 'Week updated.', await toastText(page))
  check(
    'text cleared',
    !(await page.locator('#week-text').count()) || (await page.inputValue('#week-text')) === '',
  )
  const week = await storedWeek(page)
  check('eleven commitments saved', week.length === 11, String(week.length))
  check(
    'Wednesday 1–3 saved as Class',
    week.some(
      (item) =>
        item.title === 'Class' &&
        item.kind === 'class' &&
        item.days.join() === '3' &&
        item.start === '13:00',
    ),
  )
  check('no clash: the plans fit the same week', (await page.locator('.week-clash').count()) === 0)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

{
  console.log('\n== My week: a change, this week only, and a clash you move')
  const { context, page, errors } = await newPage()
  const midterm = {
    title: 'Midterm',
    type: 'class',
    days: [4],
    start: '17:00',
    end: '19:00',
    date: '2026-11-19',
    skip: [],
  }
  await mockWeek(
    page,
    update({
      commitments: [midterm],
      question: {
        kind: 'repeat',
        text: 'No gym just this Wednesday, or every Wednesday?',
        target: 'week-0',
        answers: [
          answer('Just this Wednesday', { skip: ['2026-11-18'] }),
          answer('Every Wednesday', { days: [1, 5] }),
          answer('Keep gym'),
        ],
      },
    }),
  )
  await openMyWeek(page)
  await tellWeek(page, 'Midterm Thursday 5–7, no gym Wednesday')
  check(
    'says only the changes are shown',
    (await text(page, '.intro')).startsWith('Only what you changed.'),
  )
  check('this-week-or-every-week needs an answer first', await looksRight(page).isDisabled())
  check('says why', (await text(page, '.answer-first')) === 'Pick an answer first.')
  check(
    'one-off shown with its date',
    (await rowText(page, 'Midterm')) === 'Thu, Nov 19 · 5:00 PM–7:00 PM',
  )
  check(
    'new row tagged',
    (await page.locator('.commitment-row', { hasText: 'Midterm' }).locator('em').innerText()) ===
      'New',
  )
  await page.getByRole('button', { name: 'Just this Wednesday' }).click()
  check('Looks right enabled after answering', await looksRight(page).isEnabled())
  check(
    'gym skips just this Wednesday',
    (await rowText(page, 'Gym')) === 'Mon, Wed, Fri · 7:00 AM–8:00 AM · not Wed, Nov 18',
    await rowText(page, 'Gym'),
  )
  check(
    'changed row tagged',
    (await page.locator('.commitment-row', { hasText: 'Gym' }).locator('em').innerText()) ===
      'Changed',
  )
  await snap(page, 'week-change')
  await looksRight(page).click()
  check(
    'asks about the plan that now clashes',
    (await text(page, '.week-clash h3')) ===
      'SFMOMA student night clashes with Midterm. Move to Today 5 PM?',
    await text(page, '.week-clash h3'),
  )
  check(
    'with the window',
    (await text(page, '.week-clash p')) === 'Sun, Nov 15, 5 PM · free until 10 PM',
  )
  check(
    'clash card in view',
    await page.locator('.week-clash').evaluate((card) => {
      const box = card.getBoundingClientRect()
      const screen = card.closest('.screen').getBoundingClientRect()
      return box.top >= screen.top && box.bottom <= screen.bottom
    }),
  )
  check(
    'plan not moved before asking',
    (await storedPlan(page, 'sfmoma')).when === '2026-11-19T18:00',
  )
  await snap(page, 'week-clash')
  await page.getByRole('button', { name: 'Move', exact: true }).click()
  check('clash card gone', (await page.locator('.week-clash').count()) === 0)
  check(
    'says where it moved',
    (await toastText(page)) === 'Moved SFMOMA student night to Sun, Nov 15, 5 PM.',
    await toastText(page),
  )
  const moved = await storedPlan(page, 'sfmoma')
  check('plan moved', moved.when === '2026-11-15T17:00' && moved.freeUntil === '22:00', moved.when)
  const week = await storedWeek(page)
  check(
    'gym skip saved',
    JSON.stringify(week.find(({ id }) => id === 'week-0').skip) === '["2026-11-18"]',
  )
  check(
    'midterm saved as a one-off',
    week.some((item) => item.title === 'Midterm' && item.date === '2026-11-19'),
  )
  await page.getByRole('button', { name: 'Go back' }).click()
  check(
    'Home shows the new time',
    (await homeRowTime(page, 'SFMOMA student night')) === 'Sun, Nov 15, 5 PM',
  )
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

{
  console.log('\n== My week: a vague time, and a clash you keep')
  const { context, page, errors } = await newPage()
  await mockWeek(
    page,
    update({
      commitments: [
        { title: 'Work', type: 'shift', days: [6], start: '', end: '', date: '', skip: [] },
      ],
      question: {
        kind: 'time',
        text: 'What time is work on Saturday?',
        target: 'new:0',
        answers: [
          answer('1–5 PM', { start: '13:00', end: '17:00' }),
          answer('2–6 PM', { start: '14:00', end: '18:00' }),
          answer('3–7 PM', { start: '15:00', end: '19:00' }),
        ],
      },
    }),
  )
  await openMyWeek(page)
  await tellWeek(page, 'work Saturday afternoon')
  check(
    'no time is made up',
    (await rowText(page, 'Work')) === 'Sat · time to pick',
    await rowText(page, 'Work'),
  )
  check('a time question needs an answer first', await looksRight(page).isDisabled())
  await page.getByRole('button', { name: '2–6 PM' }).click()
  check('the answer sets the time', (await rowText(page, 'Work')) === 'Sat · 2:00 PM–6:00 PM')
  await looksRight(page).click()
  check(
    'asks about the plan that now clashes',
    (await text(page, '.week-clash h3')) ===
      'Mount Sutro trail clashes with Work. Move to Today 8 AM?',
    await text(page, '.week-clash h3'),
  )
  await page.getByRole('button', { name: 'Keep my time' }).click()
  check('clash card gone', (await page.locator('.week-clash').count()) === 0)
  check('plan kept', (await storedPlan(page, 'sutro')).when === '2026-11-21T14:30')
  // Manual editing still works, and a clash you kept isn't asked about again.
  const titles = () => page.locator('.week-summary .commitment-row b').allInnerTexts()
  const before = await titles()
  const remove = page.getByRole('button', { name: 'Remove Study group' })
  const box = await remove.boundingBox()
  check('Remove is at least 44×44', box.width >= 44 && box.height >= 44, JSON.stringify(box))
  await remove.click()
  check(
    'Remove works',
    (await page.locator('.commitment-row', { hasText: 'Study group' }).count()) === 0,
  )
  check(
    'with an Undo toast',
    (await toastText(page)) === 'Removed Study group.' &&
      (await page.getByRole('button', { name: 'Undo' }).count()) === 1,
    await toastText(page),
  )
  await page.getByRole('button', { name: 'Undo' }).click()
  check(
    'Undo puts it back where it was',
    JSON.stringify(await titles()) === JSON.stringify(before),
  )
  check('says it was undone', (await toastText(page)) === 'Undone.')
  await remove.click()
  await page.getByRole('button', { name: 'Add a study block today' }).click()
  check(
    'Add works',
    (await page.locator('.commitment-row', { hasText: 'Study block' }).count()) === 1,
  )
  check('kept clash not asked again', (await page.locator('.week-clash').count()) === 0)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

{
  console.log('\n== My week: errors')
  const { context, page, errors } = await newPage()
  await mockWeek(page, null, 502)
  await openMyWeek(page)
  await tellWeek(page, 'gym mondays 7-8')
  check(
    'error note',
    (await text(page, '#week-text-note')) ===
      'Couldn’t read that. Try again, or change your week below.',
  )
  check(
    'stays on My week with the text kept',
    (await page.inputValue('#week-text')) === 'gym mondays 7-8',
  )
  check('week unchanged', (await storedWeek(page)).length === 11)
  await page.unroute('**/api/parse-week')
  // A reply that guesses a time is refused in the browser too.
  await mockWeek(
    page,
    update({
      commitments: [
        {
          title: 'Work',
          type: 'shift',
          days: [6],
          start: '13:00',
          end: '17:00',
          date: '',
          skip: [],
        },
      ],
    }),
  )
  await tellWeek(page, 'work Saturday afternoon')
  check(
    'guessed time refused',
    (await text(page, '#week-text-note')).startsWith('Couldn’t read that.'),
  )
  check('no draft shown', (await page.locator('.week-draft').count()) === 0)
  // parse-week errors are expected here; ignore the failed-request console line.
  const unexpected = errors.filter((error) => !error.includes('502'))
  check('no page errors', unexpected.length === 0, unexpected.join(' | '))
  await context.close()
}

{
  console.log('\n== My week: mic')
  const { context, page, errors } = await newPage()
  // A stand-in for the browser's speech recognition: words while listening, final on stop.
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        setTimeout(
          () =>
            this.onresult?.({
              resultIndex: 0,
              results: [{ isFinal: false, 0: { transcript: 'monday gym' } }],
            }),
          50,
        )
      }
      stop() {
        this.onresult?.({
          resultIndex: 0,
          results: [{ isFinal: true, 0: { transcript: 'monday gym 7 to 8' } }],
        })
        this.onend?.()
      }
    }
  })
  await openMyWeek(page)
  const mic = page.getByRole('button', { name: 'Start talking' })
  const micBox = await mic.boundingBox()
  check('mic is the big first action', micBox.width >= 72 && micBox.height >= 72, JSON.stringify(micBox))
  check('no text box until asked', (await page.locator('#week-text').count()) === 0)
  check('Tap to talk', (await text(page, '.voice-status')) === 'Tap to talk')
  await mic.click()
  await page
    .locator('.transcript-box .interim', { hasText: 'monday gym' })
    .waitFor({ timeout: 2000 })
    .catch(() => {})
  check('Listening… tap to stop', (await text(page, '.voice-status')) === 'Listening… tap to stop')
  check(
    'live transcript while listening',
    (await text(page, '.transcript-box .interim')) === 'monday gym',
  )
  check(
    'transcript is announced',
    (await page.locator('.transcript-box [aria-live]').count()) === 1 &&
      (await page.locator('.voice-status[aria-live]').count()) === 1,
  )
  check(
    'can’t send while listening, and says why',
    (await page.getByRole('button', { name: 'Read my week' }).isDisabled()) &&
      (await text(page, '#read-hint')) === 'Tap stop to check what I heard first.',
  )
  await snap(page, 'week-mic')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  check(
    'words land in an editable box',
    (await page.inputValue('#week-text')) === 'monday gym 7 to 8' &&
      (await page.locator('#week-text').isEditable()) &&
      (await text(page, 'label[for=week-text]')) === 'Check what I heard, then send it',
  )
  check('transcript closes', (await page.locator('.transcript-box').count()) === 0)
  check('Read my week ready', await page.getByRole('button', { name: 'Read my week' }).isEnabled())
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()

  // The browser ends sessions on its own: listening carries on, nothing is lost or doubled.
  const flaky = await newPage()
  await flaky.page.addInitScript(() => {
    window.__speechSessions = 0
    window.SpeechRecognition = class {
      start() {
        const session = ++window.__speechSessions
        if (session === 1) {
          setTimeout(() => this.onstart?.(), 20)
          // Final words, the same final again (Chrome on Android), then words in progress,
          // then the browser ends the session by itself.
          setTimeout(() => {
            const first = { isFinal: true, 0: { transcript: 'gym monday 7 to 8' } }
            this.onresult?.({ resultIndex: 0, results: [first] })
            this.onresult?.({ resultIndex: 0, results: [first] })
            this.onresult?.({
              resultIndex: 1,
              results: [first, { isFinal: false, 0: { transcript: 'library 10' } }],
            })
            this.onend?.()
          }, 60)
        } else {
          setTimeout(() => this.onstart?.(), 20)
          setTimeout(
            () =>
              this.onresult?.({
                resultIndex: 0,
                results: [{ isFinal: true, 0: { transcript: 'to 2' } }],
              }),
            60,
          )
        }
      }
      stop() {
        setTimeout(() => this.onend?.(), 10)
      }
    }
  })
  await openMyWeek(flaky.page)
  await flaky.page.getByRole('button', { name: 'Start talking' }).click()
  check(
    'says the mic is getting ready until it records',
    (await text(flaky.page, '.voice-status')) === 'Getting the mic ready…',
  )
  await flaky.page
    .locator('.transcript-box p', { hasText: 'to 2' })
    .waitFor({ timeout: 2000 })
    .catch(() => {})
  check(
    'keeps listening when the browser ends a session',
    (await flaky.page.evaluate(() => window.__speechSessions)) === 2 &&
      (await text(flaky.page, '.voice-status')) === 'Listening… tap to stop',
  )
  await flaky.page.getByRole('button', { name: 'Stop', exact: true }).click()
  await flaky.page.locator('#week-text').waitFor({ timeout: 2000 }).catch(() => {})
  check(
    'every word kept once, across sessions',
    (await flaky.page.inputValue('#week-text').catch(() => '')) ===
      'gym monday 7 to 8 library 10 to 2',
    await flaky.page.inputValue('#week-text').catch(() => '(no box)'),
  )
  check('no page errors', flaky.errors.length === 0, flaky.errors.join(' | '))
  await flaky.context.close()

  // Reduced motion: no pulse while listening.
  const calm = await newPage()
  await calm.page.emulateMedia({ reducedMotion: 'reduce' })
  await calm.page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {}
      stop() {
        this.onend?.()
      }
    }
  })
  await openMyWeek(calm.page)
  await calm.page.getByRole('button', { name: 'Start talking' }).click()
  check(
    'no pulse with reduced motion',
    (await calm.page
      .locator('.mic-button')
      .evaluate((button) => getComputedStyle(button, '::after').animationName)) === 'none',
  )
  await calm.context.close()

  // Typing instead.
  const typed = await newPage()
  await openMyWeek(typed.page)
  await typed.page.getByRole('button', { name: 'or type it instead' }).click()
  // Focus moves in once React has drawn the box (a timer after the click); wait for it.
  await typed.page
    .waitForFunction(() => document.activeElement?.id === 'week-text', null, { timeout: 2000 })
    .catch(() => {})
  check(
    'or type it instead: a labeled box, focused',
    (await text(typed.page, 'label[for=week-text]')) === 'Your week, in your words' &&
      (await typed.page.evaluate(() => document.activeElement?.id)) === 'week-text',
  )
  await typed.context.close()

  // Mic permission denied: the text box, with a line saying why.
  const denied = await newPage()
  await denied.page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() {
        setTimeout(() => {
          this.onerror?.({ error: 'not-allowed' })
          this.onend?.()
        }, 20)
      }
      stop() {}
    }
  })
  await openMyWeek(denied.page)
  await denied.page.getByRole('button', { name: 'Start talking' }).click()
  await denied.page.locator('.voice-fallback').waitFor({ timeout: 2000 }).catch(() => {})
  check(
    'permission denied: type instead',
    (await text(denied.page, '.voice-fallback')) ===
      'Voice isn’t available here. Type your week instead.' &&
      (await denied.page.locator('#week-text').count()) === 1 &&
      (await denied.page.locator('.mic-button').count()) === 0,
  )
  await denied.context.close()

  const hidden = await newPage()
  await hidden.page.addInitScript(() => {
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
      Object.defineProperty(window, name, { value: undefined, configurable: true })
    }
  })
  await openMyWeek(hidden.page)
  // Known only once the page has loaded.
  await hidden.page.locator('.voice-fallback').waitFor({ timeout: 5000 }).catch(() => {})
  check(
    'no mic without speech recognition',
    (await hidden.page.locator('.mic-button').count()) === 0,
  )
  check(
    'text box shown directly, with why',
    (await hidden.page.locator('#week-text').count()) === 1 &&
      (await text(hidden.page, '.voice-fallback')) ===
        'Voice isn’t available here. Type your week instead.',
  )
  await hidden.context.close()
}

// ---------- 9. "Did you make it?" at 8 PM, and Home's real numbers
{
  console.log('\n== Did you make it?')
  const { context, page, errors } = await newPage()
  await page.goto(base)
  check(
    'no seeded numbers',
    (await statLine(page)) === 'This month: 0 resolved · 0 went',
    await statLine(page),
  )
  await saveViaLink(page, /Tue 10:30 AM/)
  await page.getByRole('button', { name: 'Skip for now' }).click()
  await setClock(page, '2026-11-17T19:59')
  check('not before 8 PM', (await page.locator('.checkin-copy').count()) === 0)
  await setClock(page, '2026-11-17T20:00')
  check(
    'asks at 8 PM',
    (await text(page, '.checkin-copy h1')) === 'Did you make it to the plan from that reel?',
    await text(page, '.checkin-copy h1'),
  )
  check(
    'no thumbnail: the link icon, linking to the reel',
    (await page.locator('a.checkin-image.no-image').getAttribute('href')) === reel &&
      (await page.locator('.checkin-image img').count()) === 0,
  )
  check('only own pictures', await onlyOwnPictures(page))
  await snap(page, 'checkin-link')
  await page.getByRole('button', { name: 'Yes' }).click()
  check('back on Home', await onHome(page))
  check('Yes recorded', (await lastPlan(page)).outcome === 'went')
  check(
    'no longer coming up',
    (await page.locator('.plan-row', { hasText: 'Saved reel' }).count()) === 0,
  )
  check(
    '1 resolved · 1 went',
    (await statLine(page)) === 'This month: 1 resolved · 1 went',
    await statLine(page),
  )

  // A seed plan with its own photo, in the evening.
  await setClock(page, '2026-11-19T19:59')
  check(
    'Thursday’s 6 PM plan not asked before 8 PM',
    (await page.locator('.checkin-copy').count()) === 0,
  )
  await setClock(page, '2026-11-19T20:00')
  check(
    'evening plan asked about',
    (await text(page, '.checkin-copy h1')) === 'Did you make it to SFMOMA student night?',
  )
  await page.getByRole('button', { name: 'Not now' }).click()
  check(
    'Not now: Home, nothing recorded',
    (await onHome(page)) && (await storedPlanById(page, 'sfmoma')).outcome === 'planned',
  )
  await setClock(page, '2026-11-19T20:05')
  check(
    'asked again later',
    (await text(page, '.checkin-copy h1')) === 'Did you make it to SFMOMA student night?',
  )
  check(
    'planned for this evening',
    (await text(page, '.checkin-image span')) === 'Planned for this evening',
  )
  check('its own photo', await onlyOwnPictures(page))
  await page.getByRole('button', { name: 'Not this time' }).click()
  check(
    'Not this time recorded',
    (await storedPlanById(page, 'sfmoma')).outcome === 'not-this-time',
  )
  check(
    '2 resolved · 1 went',
    (await statLine(page)) === 'This month: 2 resolved · 1 went',
    await statLine(page),
  )
  await setClock(page, '2026-11-19T21:30')
  check('not asked twice', (await page.locator('.checkin-copy').count()) === 0)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 10. "Still want this?" after 3 pushes; Keep / Let it go
{
  console.log('\n== Still want this?')
  const { context, page, errors } = await newPage()
  const openSutro = () => page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).click()
  await page.goto(base)
  // Let one plan go first, so the note has a real count.
  await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
  await page.getByRole('button', { name: 'Not anymore' }).click()
  check(
    'Not anymore: an Undo toast',
    (await toastText(page)) === 'Let go of SFMOMA student night.',
    await toastText(page),
  )
  await page.getByRole('button', { name: 'Undo' }).click()
  check(
    'Undo brings it back',
    (await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).count()) === 1 &&
      (await storedPlanById(page, 'sfmoma')).outcome === 'planned' &&
      (await statLine(page)) === 'This month: 0 resolved · 0 went',
  )
  await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
  await page.getByRole('button', { name: 'Not anymore' }).click()
  check(
    'Not anymore counts as resolved',
    (await statLine(page)) === 'This month: 1 resolved · 0 went',
  )
  // The seed trail has been pushed once; push it twice more.
  for (let push = 2; push <= 3; push++) {
    await openSutro()
    check(`push ${push}: normal moment card`, (await page.locator('.moment-actions').count()) === 1)
    await page.getByRole('button', { name: 'Next week' }).click()
  }
  await openSutro()
  check(
    'asks on the moment card after 3 pushes',
    (await text(page, '.checkin-copy h1')) === 'You’ve moved this 3 times. Still want it?',
  )
  check(
    'says how long it has waited',
    (await text(page, '.checkin-copy p')) ===
      'Mount Sutro trail has been waiting in your plans since November 11.',
  )
  check('badge', (await text(page, '.still-photo span')) === 'Moved 3 times')
  check('its own photo', await onlyOwnPictures(page))
  check(
    'real count of plans let go',
    (await text(page, '.gentle-note')) === 'Letting go is fine. 1 plan cleared this month.',
    await text(page, '.gentle-note'),
  )
  const [keep, letGo] = await Promise.all(
    ['Keep', 'Let it go'].map((name) =>
      page.getByRole('button', { name, exact: true }).evaluate((button) => ({
        className: button.className,
        width: button.getBoundingClientRect().width,
        height: button.getBoundingClientRect().height,
      })),
    ),
  )
  check(
    'Keep and Let it go have equal weight',
    JSON.stringify(keep) === JSON.stringify(letGo),
    JSON.stringify([keep, letGo]),
  )
  await snap(page, 'still-want')
  await page.getByRole('button', { name: 'Keep', exact: true }).click()
  check('Keep shows the moment card', (await page.locator('.moment-actions').count()) === 1)
  check('still planned', (await storedPlanById(page, 'sutro')).outcome === 'planned')
  await page.getByRole('button', { name: 'Close' }).click()
  await openSutro()
  check(
    'not asked again until the next push',
    (await page.locator('.moment-actions').count()) === 1,
  )
  await page.getByRole('button', { name: 'Next week' }).click()
  await openSutro()
  check(
    'asked again after another push',
    (await text(page, '.checkin-copy h1')) === 'You’ve moved this 4 times. Still want it?',
  )
  await page.getByRole('button', { name: 'Decide later' }).click()
  check(
    'Decide later: Home, nothing recorded',
    (await onHome(page)) && (await storedPlanById(page, 'sutro')).outcome === 'planned',
  )
  await openSutro()
  await page.getByRole('button', { name: 'Let it go' }).click()
  check('Let it go returns to Home', await onHome(page))
  check(
    'with an Undo toast',
    (await toastText(page)) === 'Let go of Mount Sutro trail.' &&
      (await page.getByRole('button', { name: 'Undo' }).count()) === 1,
    await toastText(page),
  )
  check(
    'archived: off Home',
    (await page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).count()) === 0,
  )
  check('recorded as let go', (await storedPlanById(page, 'sutro')).outcome === 'released')
  check(
    'counts as resolved',
    (await statLine(page)) === 'This month: 2 resolved · 0 went',
    await statLine(page),
  )
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 11. The notification's "Not now", and My week from anywhere
{
  console.log('\n== Not now on the notification; My week from every screen')
  const { context, page, errors } = await newPage()
  await page.goto(base)
  await setClock(page, '2026-11-19T17:40')
  check('notification shown', await hasNotification(page))
  check(
    'no decorative camera button',
    (await page.locator('.lock-screen button').allInnerTexts()).every((label) => label.trim()),
  )
  await page.getByRole('button', { name: 'Not now' }).click()
  check(
    'Not now: Home, nothing recorded',
    (await onHome(page)) && (await storedPlanById(page, 'sfmoma')).outcome === 'planned',
  )
  // From the moment card to My week and back.
  await page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).click()
  await page.getByRole('button', { name: 'My week', exact: true }).click()
  check('My week opens', (await text(page, 'h1')) === 'Make space for the things you saved.')
  await page.getByRole('button', { name: 'Go back' }).click()
  check('back returns where you were', (await page.locator('.moment-actions').count()) === 1)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

await browser.close()
console.log(`\n${failures ? `${failures} FAILED` : 'All checks passed'} · screenshots in ${outDir}`)
process.exit(failures ? 1 : 0)
