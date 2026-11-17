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
  type: { value: 'Bakery', source: 'bakery', confidence: 0.9 },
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
  await snap(page, 'confirm-details')
  await page.getByRole('button', { name: 'Save details' }).click()

  check('notification uses name', (await text(page, '.notification h2')) === 'Tartine Manufactory?')
  check(
    'notification detail line',
    (await text(page, '.notification p')).startsWith('Bakery · Mission'),
  )
  await snap(page, 'notification-detailed')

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
  await page.getByRole('button', { name: 'Close' }).click()
  check(
    'home lists the plan',
    (await page.locator('.plan-row', { hasText: 'Tartine Manufactory' }).count()) === 1,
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
    '?u= dropped from the URL',
    new URL(page.url()).pathname === '/' && !page.url().includes('u='),
  )
  await page.getByRole('button', { name: 'Skip for now' }).click()
  check('notification title', (await text(page, '.notification h2')) === 'The reel you saved today')
  check(
    'notification free-until',
    (await text(page, '.notification p')) === 'You’re free until 2:00 PM',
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
  await page.fill('.name-form input', 'Taco spot in the Mission')
  await snap(page, 'name-it')
  await page.getByRole('button', { name: 'Save name' }).click()
  check(
    'notification uses name',
    (await text(page, '.notification h2')) === 'Taco spot in the Mission?',
  )
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 4. Edge cases: bad ?u=, clipboard blocked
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
