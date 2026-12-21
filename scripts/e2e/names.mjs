// Browser checks for Phase 4's plan names and link kinds, in real mode: "What is it?" on the
// Saved step (nothing filled in, skippable), a read that finds no name asks it on Confirm,
// an unnamed plan is shown by what was read or by its link (never "Saved reel"), and a link
// that isn't a reel is called a link, with no screenshot option.
//
//   pnpm dev            # in another terminal
//   node scripts/e2e/names.mjs      (or pnpm test:e2e, which runs every suite)
//
// /api/analyze-reel is mocked; any request to another host is refused and counted. Time is
// Playwright's clock in Los Angeles. Env: E2E_BASE_URL, CHROME_PATH.
import { chromium } from 'playwright-core'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const reel = 'https://www.instagram.com/reel/C8xAbc123/'
const tiktok = 'https://www.tiktok.com/@someone/video/7312345678901234567'
const linkedin = 'https://www.linkedin.com/posts/someone_activity-7312345678'
const field = (value, confidence = 0.9) => ({ value, source: value, confidence })
// A read that found the kind of place and the area, but no name.
const noName = {
  name: field('', 0),
  type: field('bakery'),
  area: field('Mission'),
  hours: field('', 0),
  cost: field('', 0),
  dates: field('', 0),
}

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

// A fresh browser past the first run, in real mode.
async function newPage(init) {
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
  await page.route('**/api/analyze-reel', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(noName) }),
  )
  await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
  if (init) await page.addInitScript(init)
  await page.clock.setFixedTime(new Date('2026-12-07T09:00:00-08:00'))
  return { context, page, errors, outside }
}
const finish = async ({ context, errors, outside }) => {
  check('no page errors', errors.length === 0, errors.join(' | '))
  check('no request left the app', outside.length === 0, outside.join(' | '))
  await context.close()
}
const lastPlan = async (page) =>
  (await page.evaluate(() => JSON.parse(localStorage.getItem('gonna.real.plans') ?? '[]'))).at(-1)
const save = async (page, link) => {
  await page.goto(`${base}/save?u=${encodeURIComponent(link)}`)
  await button(page, 'Save the plan').click()
  await page.locator('.saved-note').waitFor()
}
const row = (page) => page.locator('.plan-row').first()

// ---------- 1. A reel: "What is it?", skipped, then named
{
  console.log('\n== A reel: What is it?')
  const run = await newPage()
  const { page } = run
  await save(page, reel)
  check('asks "What is it?"', (await text(page, 'h1')) === 'What is it?')
  const input = page.getByRole('textbox', { name: 'What is it?' })
  check('one field, with nothing filled in', (await input.inputValue()) === '')
  check('Save name waits for a name', await button(page, 'Save name').isDisabled())
  check('a screenshot is still offered', (await button(page, /Add a screenshot/).count()) === 1)
  check('saved without a name', (await lastPlan(page)).title === '')
  await button(page, 'Skip for now').click()
  await page.locator('.home-title').waitFor()
  check('shown as "Instagram reel"', (await text(row(page), 'b')) === 'Instagram reel')
  check(
    'with its link under it',
    (await text(row(page), 'small')) === 'instagram.com/reel/C8xAbc123',
  )
  check('never "Saved reel"', !(await page.locator('body').innerText()).includes('Saved reel'))
  await row(page).click()
  check('the moment card too', (await text(page, '.moment-copy h1')) === 'Instagram reel')
  check('a reel is still a reel', (await count(page, 'text=Open original reel')) === 1)
  await finish(run)
}

// ---------- 2. A read that finds no name: Confirm asks, type · area meanwhile
{
  console.log('\n== A read without a name')
  const run = await newPage()
  const { page } = run
  await save(page, reel)
  await button(page, /Add a screenshot/).click()
  await page.setInputFiles('input[type=file]', {
    name: 'reel.png',
    mimeType: 'image/png',
    buffer: await page.screenshot({ type: 'png' }),
  })
  await button(page, 'Continue').click()
  await button(page, 'Save details').waitFor()
  const name = page.getByRole('textbox', { name: 'What is it?' })
  check('Confirm asks "What is it?" for the name', (await name.count()) === 1)
  check('with nothing filled in', (await name.inputValue()) === '')
  check(
    'says it wasn’t found',
    (await text(page, '.fact-row.missing small')) === 'Not found. Add it or skip.',
  )
  check(
    'what was found keeps its label',
    (await page.getByRole('textbox', { name: 'Area' }).inputValue()) === 'Mission',
  )
  await button(page, 'Save details').click()
  await page.locator('.home-title').waitFor()
  check('unnamed: shown by what was read', (await text(row(page), 'b')) === 'Bakery · Mission')
  check('and where it came from', (await text(row(page), 'small')) === 'Reel from instagram.com')
  await finish(run)
}

// ---------- 3. TikTok, and a link that isn't a reel
{
  console.log('\n== Link kinds')
  const run = await newPage()
  const { page } = run
  await save(page, tiktok)
  await button(page, 'Skip for now').click()
  check('a TikTok video is a "TikTok reel"', (await text(row(page), 'b')) === 'TikTok reel')

  await save(page, linkedin)
  check(
    'a LinkedIn link: Gonna says it can’t read it',
    (await text(page, '#what-is-it-note')) ===
      'This isn’t a reel, so Gonna can’t read it. Name it yourself.',
  )
  check('no screenshot option', (await button(page, /Add a screenshot/).count()) === 0)
  check('the details can be typed', (await button(page, /Type the details/).count()) === 1)
  await button(page, 'Skip for now').click()
  await page.locator('.home-title').waitFor()
  const linkRow = page.locator('.plan-row', { hasText: 'Link from linkedin.com' })
  check('called a link on Home', (await linkRow.count()) === 1)
  await linkRow.click()
  check('the moment card calls it a link', (await count(page, 'text=Open original link')) === 1)
  check('and never a reel', !(await text(page, '.moment-copy')).includes('reel'))
  await button(page, 'Close').click()

  await save(page, linkedin)
  await button(page, /Type the details/).click()
  check('the form says LINK', (await text(page, '.reel-badge')) === 'LINK')
  check(
    'and asks "What is it?"',
    (await page.getByRole('textbox', { name: 'What is it?' }).count()) === 1,
  )
  await page.getByRole('textbox', { name: 'What is it?' }).fill('Career fair')
  await button(page, 'Save details').click()
  await page.locator('.home-title').waitFor()
  check(
    'a typed name is used',
    (await page.locator('.plan-row', { hasText: 'Career fair' }).count()) === 1,
  )
  await finish(run)
}

// ---------- 4. Plans stored as "Saved reel" before Phase 4
{
  console.log('\n== Old "Saved reel" plans')
  const run = await newPage(() =>
    localStorage.setItem(
      'gonna.real.plans',
      JSON.stringify([
        {
          id: 'reel-old',
          title: 'Saved reel',
          type: '',
          area: '',
          detail: '',
          when: '2026-12-09T18:00',
          pushCount: 0,
          outcome: 'planned',
          image: '',
          reelUrl: 'https://www.instagram.com/reel/OLD123/',
          savedAt: '2026-12-01T10:00',
        },
      ]),
    ),
  )
  const { page } = run
  await page.goto(base)
  await page.locator('.home-title').waitFor()
  check('shown as unnamed', (await text(row(page), 'b')) === 'Instagram reel')
  check('"Saved reel" is gone', !(await page.locator('body').innerText()).includes('Saved reel'))
  await finish(run)
}

await browser.close()
console.log(failures ? `\n${failures} check(s) failed.` : '\nAll name checks passed.')
process.exit(failures ? 1 : 0)
