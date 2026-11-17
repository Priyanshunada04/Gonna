// Browser click-through of both ways into saving a reel: Home → "Save a reel" (paste a
// link) and /save?u=<link>. Drives the locally installed Chrome via playwright-core.
//
//   pnpm dev            # in another terminal
//   pnpm test:e2e
//
// Env: E2E_BASE_URL (default http://localhost:3000), CHROME_PATH (default: the installed
// Google Chrome), E2E_SCREENSHOTS (default test-results/e2e).
// /api/analyze-reel is mocked, so no screenshot is sent to Anthropic.
import { mkdir, rm } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const outDir = path.resolve(process.env.E2E_SCREENSHOTS || 'test-results/e2e')
const reel = 'https://www.instagram.com/reel/C8xAbc123/?igsh=xyz'
const mockAnalysis = {
  name: { value: 'Tartine Manufactory', source: 'Tartine Manufactory', confidence: 0.92 },
  // `type` is a category, not copied text; the source quote is the evidence.
  type: { value: 'bakery', source: 'Fresh croissants daily', confidence: 0.9 },
  area: { value: 'Mission', source: 'Mission District', confidence: 0.8 },
  hours: { value: '8 AM–5 PM', source: '8-5 daily', confidence: 0.7 },
  cost: { value: '$$', source: '$$', confidence: 0.6 },
  dates: { value: '', source: '', confidence: 0 },
}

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
  (await page.locator('.coming-up').count()) === 1 &&
  (await page.locator('.moment-screen').count()) === 0 &&
  (await page.locator('.lock-screen').count()) === 0
// Sets the demo clock through its sheet, like a person would.
async function setClock(page, value) {
  await page.locator('.demo-clock').click()
  await page.fill('.clock-sheet input[type=datetime-local]', value)
  await page.getByRole('button', { name: 'Set demo time' }).click()
}
const homeRowTime = (page, title) =>
  page.locator('.plan-row', { hasText: title }).locator('em').innerText()
const momentWhen = (page) => page.locator('.moment-meta span').first().locator('b').innerText()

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

async function newPage({ clipboard = true } = {}) {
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
      body: JSON.stringify(mockAnalysis),
    }),
  )
  return { context, page, errors }
}

// ---------- 1. In-app: Home → Save a reel → paste link → when → save → screenshot details
{
  console.log('\n== In-app "Save a reel" (paste link, then screenshot details)')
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
  await snap(page, 'link-screen-invalid')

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
  await snap(page, 'link-screen-pasted')
  await continueBtn.click()

  check('goes to "When do you want to go?"', (await text(page, 'h1')) === 'When do you want to go?')
  check(
    'reel card shows link',
    (await text(page, '.reel-link-card')).includes('instagram.com/reel/C8xAbc123'),
  )
  await snap(page, 'when-screen-in-app')

  // Back keeps the link; Continue again.
  await page.getByRole('button', { name: 'Go back' }).click()
  check('back to link screen keeps link', (await page.inputValue('#reel-link')) === reel)
  await continueBtn.click()

  await page.getByRole('button', { name: /Sat 4 PM/ }).click()
  await page.getByRole('button', { name: 'Save the plan' }).click()
  check('no notification after saving', !(await hasNotification(page)))
  check(
    'save confirmation with check-in time',
    (await text(page, '.saved-note')) === 'Saved for Sat, Nov 21, 4 PM. I’ll check in at 3:30 PM.',
    await text(page, '.saved-note'),
  )
  check('details step offered', (await text(page, 'h1')) === 'Want Gonna to fill in the details?')
  const savedNow = await page.evaluate(() => JSON.parse(localStorage.getItem('gonna.plans')).at(-1))
  check(
    'plan exists before details',
    savedNow?.title === 'Saved reel' && savedNow?.reelUrl === reel,
  )
  await snap(page, 'details-step')

  await page.getByRole('button', { name: /Add a screenshot/ }).click()
  check('screenshot screen', (await text(page, 'h1')) === 'Let Gonna fill in the details.')
  const fakeScreenshot = await page.screenshot({ type: 'png' }) // any real image will do
  await page.setInputFiles('input[type=file]', {
    name: 'reel.png',
    mimeType: 'image/png',
    buffer: fakeScreenshot,
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Save details' }).waitFor()
  check(
    'confirm has no time question',
    (await page.getByText('When do you want to go?').count()) === 0,
  )
  check(
    'confirm prefilled from analysis',
    (await page.inputValue('input[aria-label=Name]')) === 'Tartine Manufactory',
  )
  check('type shown as a category', (await page.inputValue('input[aria-label=Type]')) === 'Bakery')
  await snap(page, 'confirm-details')
  await page.getByRole('button', { name: 'Save details' }).click()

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
      when: plan.when,
      freeUntil: plan.freeUntil,
    }
  })
  check('thumbnail is a JPEG data URL', stored.prefix === 'data:image/jpeg;base64,', stored.prefix)
  check('thumbnail ≤ 60 KB', stored.bytes <= 60 * 1024, `${(stored.bytes / 1024).toFixed(1)} KB`)
  check('thumbnail ~400px wide', stored.width > 0 && stored.width <= 400, `${stored.width}px`)
  check(
    'time from Sat 4 PM chip',
    stored.when === '2026-11-21T16:00' && stored.freeUntil === '19:00',
  )

  // The notification only comes in the 30 minutes before the plan.
  await setClock(page, '2026-11-21T15:00')
  check('no notification 60 min before', !(await hasNotification(page)))
  await setClock(page, '2026-11-21T15:40')
  check(
    'notification 20 min before: title',
    (await text(page, '.notification h2')) === 'Tartine Manufactory this afternoon?',
    await text(page, '.notification h2'),
  )
  check(
    'notification body',
    (await text(page, '.notification p')) ===
      'You saved this Sunday · Mission · you’re free until 7:00 PM',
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
  await snap(page, 'moment-detailed')

  // "Next week" moves the plan a week; Home must say so and agree with the moment card.
  const before = await momentWhen(page)
  check('moment WHEN before push', before === 'Sat, Nov 21, 4 PM', before)
  await page.getByRole('button', { name: 'Next week' }).click()
  check(
    'Home says the plan moved',
    (await text(page, '.saved-note')) ===
      'Moved Tartine Manufactory to Sat, Nov 28, 4 PM. I’ll check in at 3:30 PM.',
    await text(page, '.saved-note'),
  )
  const rowAfter = await homeRowTime(page, 'Tartine Manufactory')
  check('Home row shows the new date', rowAfter === 'Sat, Nov 28, 4 PM', rowAfter)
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
  await snap(page, 'home-after-in-app')
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 2. /save?u= → when → save → skip
{
  console.log('\n== /save?u= (skip details)')
  const { context, page, errors } = await newPage()
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  check(
    'opens on "When do you want to go?"',
    (await text(page, 'h1')) === 'When do you want to go?',
  )
  check(
    'same reel card',
    (await text(page, '.reel-link-card')).includes('instagram.com/reel/C8xAbc123'),
  )
  await snap(page, 'when-screen-shared')
  await page.getByRole('button', { name: 'Save the plan' }).click()
  check('same details step', (await text(page, 'h1')) === 'Want Gonna to fill in the details?')
  check(
    'save confirmation',
    (await text(page, '.saved-note')) === 'Saved for Sun, Nov 15, 10 AM. I’ll check in at 9:30 AM.',
    await text(page, '.saved-note'),
  )
  check(
    '?u= dropped from the URL',
    new URL(page.url()).pathname === '/' && !page.url().includes('u='),
  )
  await page.getByRole('button', { name: 'Skip for now' }).click()
  check('"Skip for now" returns to Home (not the moment card)', await onHome(page))
  await setClock(page, '2026-11-15T09:45')
  check(
    'notification title (no details)',
    (await text(page, '.notification h2')) === 'Saved reel this morning?',
    await text(page, '.notification h2'),
  )
  check(
    'notification body leaves out unknown area',
    (await text(page, '.notification p')) === 'You saved this today · you’re free until 2:00 PM',
    await text(page, '.notification p'),
  )
  await snap(page, 'notification-undetailed')
  await page.locator('.notification').click()
  check(
    'moment placeholder links to reel',
    (await page.locator('a.moment-image.no-image').getAttribute('href')) === reel,
  )
  check('moment shows FREE UNTIL', (await text(page, '.moment-meta')).includes('FREE UNTIL'))
  await snap(page, 'moment-undetailed')
  await page.getByRole('button', { name: 'Close' }).click()
  const row = page.locator('.plan-row', { hasText: 'Saved reel' })
  check('home row with link icon', (await row.locator('.plan-placeholder').count()) === 1)
  check('home row meta', (await row.locator('small').innerText()) === 'Reel from instagram.com')
  await snap(page, 'home-after-shared')
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 3. /save?u= → name it; back from the when screen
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
  await snap(page, 'name-it')
  await page.getByRole('button', { name: 'Save name' }).click()
  check('"Save name" returns to Home (not the moment card)', await onHome(page))
  check(
    'home lists the named plan',
    (await page.locator('.plan-row', { hasText: 'Taco spot in the Mission' }).count()) === 1,
  )
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 4. "Next week" on a plan that has already passed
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
  check('pushed a week past now, not into the past', row === 'Thu, Dec 17, 6 PM', row)
  await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
  check('moment card matches Home', (await momentWhen(page)) === row)
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 5. Edge cases: bad ?u=, clipboard blocked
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
  await snap(page, 'edge-enter')
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

await browser.close()
console.log(`\n${failures ? `${failures} FAILED` : 'All checks passed'} · screenshots in ${outDir}`)
process.exit(failures ? 1 : 0)
