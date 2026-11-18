// Browser click-through of both ways into saving a reel: Home → "Save a reel" (paste a
// link) and /save?u=<link>. Drives the locally installed Chrome via playwright-core.
//
//   pnpm dev            # in another terminal
//   pnpm test:e2e
//
// Env: E2E_BASE_URL (default http://localhost:3000), CHROME_PATH (default: the installed
// Google Chrome), E2E_SCREENSHOTS (default test-results/e2e).
// /api/analyze-reel is mocked, so no screenshot is sent to Anthropic.
//
// Times come from the free-time engine and the seed week (src/lib/my-week.ts): the demo
// clock starts at Sun, Nov 15, 7 AM; Sun has study 1–4 PM, Mon office 9–1 and a lecture
// 4–6:45 PM, Tue a lecture 9:30–12:30, Thu office 1–5 PM.
import { mkdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'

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
  'Tomorrow 1 PM · free until 4 PM',
  'Tue 8 AM · free until 9:30 AM',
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
const lastPlan = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.plans')).at(-1))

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
  check('invalid note shown', (await text(page, '#reel-link-note')).includes('doesn’t look like'))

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

  await page.getByRole('button', { name: /Tue 8 AM/ }).click()
  check(
    'hint spells out the choice',
    (await text(page, '.when-hint')) === 'Tue, Nov 17, 8 AM · free until 9:30 AM',
    await text(page, '.when-hint'),
  )
  await page.getByRole('button', { name: 'Save the plan' }).click()
  check('no notification after saving', !(await hasNotification(page)))
  check(
    'save confirmation with check-in time',
    (await text(page, '.saved-note')) === 'Saved for Tue, Nov 17, 8 AM. I’ll check in at 7:30 AM.',
    await text(page, '.saved-note'),
  )
  check('details step offered', (await text(page, 'h1')) === 'Want Gonna to fill in the details?')
  const savedNow = await lastPlan(page)
  check(
    'plan saved into the free window',
    savedNow?.title === 'Saved reel' &&
      savedNow?.when === '2026-11-17T08:00' &&
      savedNow?.freeUntil === '09:30',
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

  // Tue 8 AM fits a bakery open 8–5: no "Move to …?" prompt.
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
    const plan = JSON.parse(localStorage.getItem('gonna.plans')).at(-1)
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
  await setClock(page, '2026-11-17T07:00')
  check('no notification 60 min before', !(await hasNotification(page)))
  await setClock(page, '2026-11-17T07:40')
  check(
    'notification 20 min before: title',
    (await text(page, '.notification h2')) === 'Tartine Manufactory this morning?',
    await text(page, '.notification h2'),
  )
  check(
    'notification body',
    (await text(page, '.notification p')) ===
      'You saved this Sunday · Mission · you’re free until 9:30 AM',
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
  check('moment WHEN before push', before === 'Tue, Nov 17, 8 AM', before)
  await page.getByRole('button', { name: 'Next week' }).click()
  check(
    'Home says where the plan moved',
    (await text(page, '.saved-note')) ===
      'Moved Tartine Manufactory to Tue, Nov 24, 8 AM. I’ll check in at 7:30 AM.',
    await text(page, '.saved-note'),
  )
  const rowAfter = await homeRowTime(page, 'Tartine Manufactory')
  check('Home row shows the new date', rowAfter === 'Tue, Nov 24, 8 AM', rowAfter)
  await snap(page, 'home-after-push')
  await page.locator('.plan-row', { hasText: 'Tartine Manufactory' }).click()
  check('moment card matches Home after push', (await momentWhen(page)) === rowAfter)
  await page.getByRole('button', { name: 'Close' }).click()
  check(
    'moved notice clears once you leave Home',
    (await page.locator('.saved-note').count()) === 0,
  )
  check(
    'no stock bakery photo anywhere on home',
    (await page.locator('img[src*="1548538931"]').count()) === 0,
  )
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 2. Details that clash with the chosen time: "closes at …. Move to …?"
{
  console.log('\n== Clashing details (Move / Keep my time)')
  const { context, page, errors } = await newPage({ hours: '8 AM–12 PM' })
  // Monday 1 PM is after a noon closing.
  await saveViaLink(page, /Tomorrow 1 PM/)
  await addScreenshot(page)
  await page.getByRole('button', { name: 'Save details' }).click()
  check(
    'clash headline',
    (await text(page, 'h1')) === 'Tartine Manufactory closes at 12 PM.',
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
    (await text(page, '.saved-note')) ===
      'Moved Tartine Manufactory to Sun, Nov 15, 8 AM. I’ll check in at 7:30 AM.',
    await text(page, '.saved-note'),
  )

  // Same again, but keep the time.
  await saveViaLink(page, /Tomorrow 1 PM/)
  await addScreenshot(page)
  await page.getByRole('button', { name: 'Save details' }).click()
  check(
    'clash prompt shown again',
    (await text(page, 'h1')) === 'Tartine Manufactory closes at 12 PM.',
  )
  await page.getByRole('button', { name: 'Keep my time' }).click()
  check('"Keep my time" returns to Home', await onHome(page))
  const kept = await lastPlan(page)
  check('time kept', kept.when === '2026-11-16T13:00', kept.when)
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
    (await text(page, '.saved-note')) ===
      'Saved for Sun, Nov 15, 8 AM. I’ll check in at 7:30 AM.',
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
  // Event → evenings; Thu Dec 17 is free after the 1–5 PM office shift.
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

await browser.close()
console.log(`\n${failures ? `${failures} FAILED` : 'All checks passed'} · screenshots in ${outDir}`)
process.exit(failures ? 1 : 0)
