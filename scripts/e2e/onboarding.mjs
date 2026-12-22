// Browser checks for Phase 4's first run, in real mode: step 1 (what Gonna and its AI do),
// step 2 (My week), step 3 (one save), "Step n of 3" on each, every step skippable, back
// between steps, and the bar only during the first run.
//
//   pnpm dev            # in another terminal
//   node scripts/e2e/onboarding.mjs      (or pnpm test:e2e, which runs every suite)
//
// /api/parse-week is mocked; any request to another host is refused and counted. Time is
// Playwright's clock in Los Angeles. Env: E2E_BASE_URL, CHROME_PATH.
import { chromium } from 'playwright-core'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const reel = 'https://www.instagram.com/reel/C8xAbc123/'
const weekReply = {
  mode: 'replace',
  commitments: [
    {
      title: 'Gym',
      type: 'gym',
      days: [1, 3, 5],
      start: '07:00',
      end: '08:00',
      date: '',
      skip: [],
    },
  ],
  remove: [],
  change: [],
  question: null,
}

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const text = async (page, selector) => (await page.locator(selector).first().innerText()).trim()
const count = (page, selector) => page.locator(selector).count()
const button = (page, name) => page.getByRole('button', { name, exact: true })
const step = async (page) =>
  (await count(page, '.onboarding-bar')) ? text(page, '.onboarding-bar p') : ''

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

// A fresh browser on its first open (no first-run mark, no data).
async function newPage() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: 'America/Los_Angeles',
  })
  const page = await context.newPage()
  const errors = []
  const outside = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (new URL(url).origin === new URL(base).origin) return route.fallback()
    outside.push(url)
    return route.abort()
  })
  await page.route('**/api/parse-week', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(weekReply),
    }),
  )
  await page.clock.setFixedTime(new Date('2026-12-07T09:00:00-08:00'))
  await page.goto(base)
  await page.locator('.first-run-content').waitFor()
  return { context, page, errors, outside }
}
const finish = async ({ context, errors, outside }) => {
  check('no page errors', errors.length === 0, errors.join(' | '))
  check('no request left the app', outside.length === 0, outside.join(' | '))
  await context.close()
}
const realPlans = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.real.plans') ?? '[]'))
const realWeek = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.real.commitments') ?? '[]'))

// ---------- 1. All three steps: week, one save, Home
{
  console.log('\n== First run: all three steps')
  const run = await newPage()
  const { page } = run
  check('step 1 of 3', (await step(page)) === 'STEP 1 OF 3', await step(page))
  check('heading', (await text(page, 'h1')) === 'Save the plan, not just the reel.')
  check(
    'says what the AI does and doesn’t do',
    (await page.locator('.first-run-ai li').allInnerTexts()).join(' | ') ===
      'It reads only what you share: a screenshot of a reel, or your week. | ' +
        'Gonna suggests times that fit. You pick one. | Nothing is ever scheduled on its own.',
  )
  check(
    'Set up my week, Try the demo, Skip setup',
    (await button(page, 'Set up my week').count()) === 1 &&
      (await button(page, 'Try the demo').count()) === 1 &&
      (await button(page, 'Skip setup').count()) === 1,
  )
  const skipBox = await button(page, 'Skip setup').boundingBox()
  check('Skip setup is a 44 pt target', (skipBox?.height ?? 0) >= 44, String(skipBox?.height))
  check('no Shortcut while its link is empty', (await page.getByText(/Shortcut/).count()) === 0)

  await button(page, 'Set up my week').click()
  check('step 2 of 3 is My week', (await step(page)) === 'STEP 2 OF 3', await step(page))
  check('heading', (await text(page, 'h1')) === 'Make space for the things you saved.')
  check('an empty week can be skipped', (await text(page, '.onboarding-bar button')) === 'Skip')
  await button(page, 'Go back').click()
  check('back goes to step 1', (await step(page)) === 'STEP 1 OF 3')
  await button(page, 'Set up my week').click()

  if (!(await page.locator('#week-text').count())) await button(page, 'or type it instead').click()
  await page.fill('#week-text', 'Gym Mon Wed Fri 7 to 8')
  await button(page, 'Read my week').click()
  await button(page, 'Looks right').click()
  check(
    'the week is kept',
    (await realWeek(page)).length === 1,
    String((await realWeek(page)).length),
  )
  check('with a week, the step says Next', (await text(page, '.onboarding-bar button')) === 'Next')

  await button(page, 'Next').click()
  check('step 3 of 3 is one save', (await step(page)) === 'STEP 3 OF 3', await step(page))
  check('heading', (await text(page, 'h1')) === 'Turn a save into a plan.')
  await button(page, 'My week').click()
  check('My week from step 3 has no step bar', (await step(page)) === '')
  await button(page, 'Go back').click()
  check('and goes back to step 3', (await step(page)) === 'STEP 3 OF 3')
  await button(page, 'Go back').click()
  check('back from step 3 goes to step 2', (await step(page)) === 'STEP 2 OF 3')
  await button(page, 'Next').click()

  await page.fill('#reel-link', reel)
  await button(page, 'Continue').click()
  check('Continue goes on to “When?”, without the bar', (await step(page)) === '')
  await button(page, 'Save the plan').click()
  await button(page, 'Skip for now').click()
  await page.locator('.home-title').waitFor()
  check('one plan saved', (await realPlans(page)).length === 1)
  await button(page, 'Save a reel').click()
  check('Save a reel later has no step bar', (await step(page)) === '')
  await page.reload()
  await page.locator('.home-title').waitFor()
  check('the first run only once', (await count(page, '.first-run-content')) === 0)
  await finish(run)
}

// ---------- 2. Skipping
{
  console.log('\n== First run: skip each step')
  const run = await newPage()
  const { page } = run
  await button(page, 'Set up my week').click()
  await button(page, 'Skip').click()
  check('Skip on step 2 goes to step 3', (await step(page)) === 'STEP 3 OF 3')
  check('nothing kept for the week', (await realWeek(page)).length === 0)
  await button(page, 'Skip').click()
  await page.locator('.home-title').waitFor()
  check('Skip on step 3 goes Home', (await text(page, '.home-title h1')) === 'Good morning.')
  check('no plans', (await realPlans(page)).length === 0)
  await page.reload()
  await page.locator('.home-title').waitFor()
  check('the first run is done', (await count(page, '.first-run-content')) === 0)
  await finish(run)

  const skip = await newPage()
  await button(skip.page, 'Skip setup').click()
  await skip.page.locator('.home-title').waitFor()
  check('Skip setup goes straight Home', (await count(skip.page, '.home-title')) === 1)
  await skip.page.reload()
  await skip.page.locator('.home-title').waitFor()
  check('and the first run is done', (await count(skip.page, '.first-run-content')) === 0)
  await finish(skip)

  const demo = await newPage()
  await button(demo.page, 'Try the demo').click()
  await demo.page.locator('.home-title').waitFor()
  check('Try the demo still opens the demo', (await count(demo.page, '.demo-clock')) === 1)
  await finish(demo)
}

await browser.close()
console.log(failures ? `\n${failures} check(s) failed.` : '\nAll onboarding checks passed.')
process.exit(failures ? 1 : 0)
