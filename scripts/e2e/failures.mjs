// Browser checks for Phase 4's failure states, in real mode: offline (saving works, AI steps
// wait, "Read now" once back), the AI down ("Try again", "Name it myself"), an unreadable
// screenshot, too many tries (a clock time), slow and timed-out reads, My week's failures,
// and storage full ("Remove pictures from past plans", then the save goes through).
//
//   pnpm dev            # in another terminal
//   node scripts/e2e/failures.mjs      (or pnpm test:e2e, which runs every suite)
//
// Both APIs are mocked per check; any other host is refused and counted. Time is
// Playwright's clock in Los Angeles. Env: E2E_BASE_URL, CHROME_PATH.
import { chromium } from 'playwright-core'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const reel = 'https://www.instagram.com/reel/C8xAbc123/'
const field = (value) => ({ value, source: value, confidence: value ? 0.9 : 0 })
// No type, so no opening-hours guess can move the plan (that's the Reschedule screen).
const read = (name) => ({
  name: field(name),
  type: field(''),
  area: field('Mission'),
  hours: field(''),
  cost: field(''),
  dates: field(''),
})
const nothing = { ...read(''), area: field('') }
const weekReply = {
  mode: 'replace',
  commitments: [
    { title: 'Gym', type: 'gym', days: [1], start: '07:00', end: '08:00', date: '', skip: [] },
  ],
  remove: [],
  change: [],
  question: null,
}
const downMessage = 'Gonna couldn’t reach its AI just now. Try again, or name it yourself.'
const offline = 'You’re offline. This needs the internet; it’ll work when you’re back.'

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
const text = async (page, selector) => (await page.locator(selector).first().innerText()).trim()
const count = (page, selector) => page.locator(selector).count()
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

// A fresh real-mode page. `api.analyze` / `api.week` are what the mocks answer next:
// { status, body, headers }, or 'hang' to never answer.
async function newPage({ init, clock = 'fixed', at = '2026-12-07T15:12:30-08:00' } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: 'America/Los_Angeles',
  })
  const page = await context.newPage()
  const errors = []
  const outside = []
  const api = {
    analyze: { status: 200, body: read('Butter & Crumble') },
    week: { status: 200, body: weekReply },
  }
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    // Going offline cuts the dev server's hot-reload socket, and the mocked failures log as
    // failed loads; neither is the app's error.
    if (
      msg.type() === 'error' &&
      !/WebSocket|webpack-hmr|ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(msg.text())
    )
      errors.push(msg.text())
  })
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (new URL(url).origin === new URL(base).origin) return route.fallback()
    outside.push(url)
    return route.abort()
  })
  const answer = (key) => (route) => {
    const reply = api[key]
    if (reply === 'hang') return
    return route.fulfill({
      status: reply.status,
      headers: reply.headers ?? {},
      contentType: 'application/json',
      body: JSON.stringify(reply.body ?? { error: 'The screenshot could not be read.' }),
    })
  }
  await page.route('**/api/analyze-reel', answer('analyze'))
  await page.route('**/api/parse-week', answer('week'))
  await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
  if (init) await page.addInitScript(init)
  if (clock === 'fixed') await page.clock.setFixedTime(new Date(at))
  else await page.clock.install({ time: new Date(at) })
  return { context, page, errors, outside, api }
}
const finish = async ({ context, errors, outside }) => {
  check('no page errors', errors.length === 0, errors.join(' | '))
  check('no request left the app', outside.length === 0, outside.join(' | '))
  await context.close()
}
const plans = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.real.plans') ?? '[]'))
const save = async (page) => {
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await button(page, 'Save the plan').click()
  await page.locator('.saved-note').waitFor()
}
const pickScreenshot = async (page) => {
  await page.getByRole('button', { name: /Add a screenshot/ }).click()
  await page.setInputFiles('input[type=file]', {
    name: 'reel.png',
    mimeType: 'image/png',
    buffer: await page.screenshot({ type: 'png' }),
  })
}
const failureText = (page) => text(page, '.ai-failure p')

// ---------- 1. Offline: saving works, the read waits, "Read now" once back
{
  console.log('\n== Offline')
  const run = await newPage()
  const { page, context } = run
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await context.setOffline(true)
  await button(page, 'Save the plan').click()
  await page.locator('.saved-note').waitFor()
  const saved = (await plans(page)).at(-1)
  check(
    'saving works offline',
    saved?.when && saved.savedOffline === true,
    JSON.stringify(saved?.savedOffline),
  )
  await pickScreenshot(page)
  check('Continue waits for the internet', await button(page, 'Continue').isDisabled())
  check('and says why', (await text(page, '#screenshot-hint')) === offline)
  await button(page, 'Go back').click()
  await button(page, 'Skip for now').click()
  await page.locator('.home-title').waitFor()
  check('no "Read now" while offline', (await count(page, '.read-later')) === 0)
  await context.setOffline(false)
  await page.locator('.read-later').waitFor()
  check(
    'back online: "Not read yet · Read now"',
    (await text(page, '.read-later')).replace(/\s+/g, ' ') === 'Not read yet · Read now',
    await text(page, '.read-later'),
  )
  await button(page, 'Read now').click()
  check(
    'Read now opens the screenshot step',
    (await text(page, 'h1')) === 'Let Gonna fill in the details.',
  )
  await button(page, 'Go back').click()
  check('and its back button goes Home', (await count(page, '.home-title')) === 1)
  await button(page, 'Read now').click()
  await page.setInputFiles('input[type=file]', {
    name: 'reel.png',
    mimeType: 'image/png',
    buffer: await page.screenshot({ type: 'png' }),
  })
  await button(page, 'Continue').click()
  await button(page, 'Save details').click()
  await page.locator('.home-title').waitFor()
  check('read: the offer is gone', (await count(page, '.read-later')) === 0)
  check('the plan is named', (await plans(page)).at(-1)?.title === 'Butter & Crumble')
  await finish(run)
}

// ---------- 2. AI down, unreadable, too many tries
{
  console.log('\n== Screenshot read failures')
  const run = await newPage()
  const { page, api } = run
  await save(page)
  await pickScreenshot(page)
  api.analyze = { status: 503 }
  await button(page, 'Continue').click()
  await page.locator('.ai-failure').waitFor()
  check('AI down: says so', (await failureText(page)) === downMessage, await failureText(page))
  check(
    'offers Try again and Name it myself',
    (await button(page, 'Try again').count()) === 1 &&
      (await button(page, 'Name it myself').count()) === 1,
  )
  check('the plan is still saved', (await plans(page)).length === 1)

  api.analyze = { status: 400 }
  await button(page, 'Try again').click()
  await page.locator('.ai-failure').waitFor()
  check(
    'unreadable: try a clearer one',
    (await failureText(page)) ===
      'Gonna couldn’t read this screenshot. Try a clearer one, or name it yourself.',
  )
  check('no Try again for the same screenshot', (await button(page, 'Try again').count()) === 0)

  api.analyze = { status: 200, body: nothing }
  await button(page, 'Continue').click()
  await page.locator('.ai-failure').waitFor()
  check(
    'a read that found nothing counts as unreadable',
    (await failureText(page)).startsWith('Gonna couldn’t read this screenshot.'),
  )

  api.analyze = { status: 429, headers: { 'Retry-After': '1650' } }
  await button(page, 'Continue').click()
  await page.locator('.ai-failure').waitFor()
  check(
    'too many tries: a clock time',
    (await failureText(page)) === 'Too many tries. Try again after 3:40 PM.',
    await failureText(page),
  )

  await button(page, 'Name it myself').click()
  check('Name it myself: the details form', (await text(page, '.header-title')) === 'Add details')
  check(
    'asks "What is it?", empty',
    (await page.getByRole('textbox', { name: 'What is it?' }).inputValue()) === '',
  )
  await page.getByRole('textbox', { name: 'What is it?' }).fill('Taco spot')
  await button(page, 'Save details').click()
  await page.locator('.home-title').waitFor()
  const plan = (await plans(page)).at(-1)
  check(
    'named, and the screenshot kept as its picture',
    plan.title === 'Taco spot' && plan.image.startsWith('data:image/'),
  )
  await finish(run)
}

// ---------- 3. Slow, then timed out; Try again works
{
  console.log('\n== Slow and timed out')
  const run = await newPage({ clock: 'install' })
  const { page, api } = run
  await save(page)
  await pickScreenshot(page)
  api.analyze = 'hang'
  const sent = page.waitForRequest(/\/api\/analyze-reel/)
  await button(page, 'Continue').click()
  await sent
  await page.clock.runFor(14_000)
  check(
    'not slow before 15 s',
    (await page.getByRole('status').filter({ hasText: 'Taking longer' }).count()) === 0,
  )
  await page.clock.runFor(2_000)
  check(
    'after 15 s: "Taking longer than usual…"',
    (await page.getByRole('status').filter({ hasText: 'Taking longer than usual…' }).count()) === 1,
  )
  await page.clock.runFor(30_000)
  await page.locator('.ai-failure').waitFor()
  check('gives up after 45 s, as AI down', (await failureText(page)) === downMessage)
  api.analyze = { status: 200, body: read('Butter & Crumble') }
  await button(page, 'Try again').click()
  await button(page, 'Save details').waitFor()
  check(
    'Try again reads it',
    (await page.getByRole('textbox', { name: 'Name' }).inputValue()) === 'Butter & Crumble',
  )
  await finish(run)
}

// ---------- 4. My week
{
  console.log('\n== My week failures')
  const run = await newPage()
  const { page, api, context } = run
  await page.goto(base)
  await button(page, 'My week').click()
  if (!(await count(page, '#week-text'))) await button(page, 'or type it instead').click()
  await page.fill('#week-text', 'Gym Monday 7 to 8')
  await context.setOffline(true)
  await page.waitForFunction(() => !navigator.onLine)
  check('offline: Read my week waits', await button(page, 'Read my week').isDisabled())
  check('and says why', (await text(page, '#read-hint')) === offline)
  await context.setOffline(false)
  await page.waitForFunction(() => navigator.onLine)
  api.week = { status: 502, body: { error: 'The week could not be read.' } }
  await button(page, 'Read my week').click()
  await page.waitForFunction(() => document.querySelector('#week-text-note')?.textContent)
  check(
    'down: the same note as before',
    (await text(page, '#week-text-note')) ===
      'Couldn’t read that. Try again, or change your week below.',
  )
  check('the text is kept', (await page.inputValue('#week-text')) === 'Gym Monday 7 to 8')
  check('the button says Try again', (await button(page, 'Try again').count()) === 1)
  api.week = { status: 429, headers: { 'Retry-After': '1650' }, body: { error: 'x' } }
  await button(page, 'Try again').click()
  await page.waitForFunction(() =>
    document.querySelector('#week-text-note')?.textContent?.startsWith('Too many'),
  )
  check(
    '429: a clock time',
    (await text(page, '#week-text-note')) === 'Too many tries. Try again after 3:40 PM.',
  )
  api.week = { status: 200, body: weekReply }
  await button(page, 'Read my week').click()
  await button(page, 'Looks right').waitFor()
  check('then it reads', (await count(page, '.week-draft')) === 1)
  await finish(run)
}

// ---------- 5. Storage full
{
  console.log('\n== Storage full')
  // A past plan with a big picture, and a storage that holds only a little more than it.
  const run = await newPage({
    init: () => {
      const picture = `data:image/jpeg;base64,${'A'.repeat(4000)}`
      const past = {
        id: 'reel-past',
        title: 'Old bakery',
        type: '',
        area: '',
        detail: '',
        when: '2026-12-01T10:00',
        pushCount: 0,
        outcome: 'went',
        resolvedAt: '2026-12-01T12:00',
        image: picture,
        reelUrl: 'https://www.instagram.com/reel/OLD1/',
        savedAt: '2026-11-30T10:00',
      }
      const value = JSON.stringify([past])
      const setItem = Storage.prototype.setItem
      setItem.call(localStorage, 'gonna.real.plans', value)
      const limit = value.length + 200
      Storage.prototype.setItem = function (key, next) {
        if (key === 'gonna.real.plans' && String(next).length > limit)
          throw new DOMException('Quota exceeded', 'QuotaExceededError')
        return setItem.call(this, key, next)
      }
    },
  })
  const { page } = run
  await save(page)
  await button(page, 'Skip for now').click()
  await page.locator('.home-title').waitFor()
  check(
    'Home says the newest plan wasn’t saved',
    (await text(page, '.storage-full h2')) === 'Gonna couldn’t save your newest plan.' &&
      (await text(page, '.storage-full p')) === 'This phone’s storage for Gonna is full.',
  )
  check('the plan is still on screen', (await count(page, '.plan-row')) === 1)
  check('not stored yet', (await plans(page)).length === 1)
  await button(page, 'Remove pictures from past plans').click()
  await page.waitForFunction(() => !document.querySelector('.storage-full'))
  const stored = await plans(page)
  check('then the save goes through', stored.length === 2, String(stored.length))
  check(
    'without the past picture',
    stored.every((plan) => !plan.image),
  )
  await finish(run)
}

await browser.close()
console.log(failures ? `\n${failures} check(s) failed.` : '\nAll failure-state checks passed.')
process.exit(failures ? 1 : 0)
