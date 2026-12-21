// Browser checks for Phase 4's privacy note and Home Screen tip, in real mode: the note from
// Settings and from the screenshot step (its short version, its links, back where you came
// from), Home's one-time tip on iPhone Safari only (after the first plan, "Why?" opens the
// storage section, "Got it" for good), and that the app asks no other host for anything
// (fonts and demo photos are Gonna's own).
//
//   pnpm dev            # in another terminal
//   node scripts/e2e/privacy.mjs      (or pnpm test:e2e, which runs every suite)
//
// Deliberately without offline.mjs: nothing should leave localhost, and any request that
// does is counted. Time is Playwright's clock in Los Angeles. Env: E2E_BASE_URL, CHROME_PATH.
import { chromium } from 'playwright-core'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
const reel = 'https://www.instagram.com/reel/C8xAbc123/'
const iphoneSafari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'
const tipText =
  'Add Gonna to your Home Screen so Safari doesn’t clear your plans after 7 days without use.'

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}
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

// A fresh browser past the first run. Any request to another host is refused and counted.
async function newPage({ userAgent, init } = {}) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    timezoneId: 'America/Los_Angeles',
    ...(userAgent ? { userAgent } : {}),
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
  await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
  if (init) await page.addInitScript(init)
  await page.clock.setFixedTime(new Date('2026-12-07T09:00:00-08:00'))
  return { context, page, errors, outside }
}
const savePlan = async (page) => {
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await button(page, 'Save the plan').click()
  await button(page, 'Skip for now').click()
  await page.locator('.home-title').waitFor()
}

// ---------- 1. The note, from Settings
{
  console.log('\n== Privacy note from Settings')
  const { context, page, errors, outside } = await newPage()
  await page.goto(base)
  await button(page, 'Settings').click()
  await button(page, 'Privacy').click()
  check('opens the note', (await page.locator('h1').innerText()) === 'Privacy')
  const short = await page.locator('.privacy-short li').allInnerTexts()
  check(
    'a three-line short version at the top',
    JSON.stringify(short) ===
      JSON.stringify([
        'Your plans stay on this phone.',
        'A screenshot or your week goes to the AI only when you tap.',
        'Nothing you send is saved on our server.',
      ]),
    short.join(' | '),
  )
  const headings = await page.locator('.privacy-content h2').allInnerTexts()
  check(
    'the four parts, in order',
    headings.slice(1).join(' | ') ===
      'What goes to the AI, and when | What Gonna’s server keeps | What stays on this phone | Anthropic',
    headings.join(' | '),
  )
  const links = await page
    .locator('.privacy-content a')
    .evaluateAll((all) => all.map((a) => [a.getAttribute('href'), a.target, a.rel]))
  check(
    'links to MDN, Vercel, WebKit and Anthropic’s terms and DPA, in a new tab',
    JSON.stringify(links.map(([href]) => new URL(href).hostname)) ===
      JSON.stringify([
        'developer.mozilla.org',
        'vercel.com',
        'webkit.org',
        'www.anthropic.com',
        'www.anthropic.com',
      ]) && links.every(([, target, rel]) => target === '_blank' && rel.includes('noopener')),
    JSON.stringify(links),
  )
  check(
    'quotes Anthropic’s terms',
    (await page.locator('.privacy-content').innerText()).includes(
      '“Anthropic may not train models on Customer Content from Services.”',
    ),
  )
  await button(page, 'Go back').click()
  check('back to Settings', (await count(page, '.settings-content')) === 1)
  check('nothing asked of another host', outside.length === 0, outside.join(' | '))
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 2. The note, from the screenshot step
{
  console.log('\n== Privacy note from the screenshot step')
  const { context, page, errors, outside } = await newPage()
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await button(page, 'Save the plan').click()
  await page.getByRole('button', { name: /Add a screenshot/ }).click()
  await button(page, 'What’s sent and kept').click()
  check('opens the note', (await page.locator('h1').innerText()) === 'Privacy')
  await button(page, 'Go back').click()
  check(
    'back to the screenshot step',
    (await page.locator('h1').innerText()) === 'Let Gonna fill in the details.',
  )
  check('nothing asked of another host', outside.length === 0, outside.join(' | '))
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}

// ---------- 3. The Home Screen tip: iPhone Safari only, after the first plan, once
{
  console.log('\n== Home Screen tip')
  const { context, page, errors, outside } = await newPage({ userAgent: iphoneSafari })
  await page.goto(base)
  await page.locator('.home-title').waitFor()
  check('not before the first plan', (await count(page, '.home-tip')) === 0)
  await savePlan(page)
  check(
    'after the first plan, with the exact words',
    (await page.locator('.home-tip p').innerText()) === tipText,
  )
  await button(page, 'Why?').click()
  check(
    '"Why?" opens the note at "What stays on this phone"',
    await page
      .locator('#privacy-storage')
      .evaluate((heading) => heading === document.activeElement),
  )
  await button(page, 'Go back').click()
  check('gone after "Why?"', (await count(page, '.home-tip')) === 0)
  await page.reload()
  await page.locator('.home-title').waitFor()
  check('and stays gone', (await count(page, '.home-tip')) === 0)
  check('fonts and photos come from Gonna itself', outside.length === 0, outside.join(' | '))
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()

  const gotIt = await newPage({ userAgent: iphoneSafari })
  await savePlan(gotIt.page)
  await button(gotIt.page, 'Got it').click()
  await gotIt.page.reload()
  await gotIt.page.locator('.home-title').waitFor()
  check('"Got it" hides it for good', (await count(gotIt.page, '.home-tip')) === 0)
  await gotIt.context.close()

  const chrome = await newPage({ userAgent: iphoneSafari.replace('Version/26.1', 'CriOS/143.0') })
  await savePlan(chrome.page)
  check('not in Chrome on iPhone', (await count(chrome.page, '.home-tip')) === 0)
  await chrome.context.close()

  const desktop = await newPage()
  await savePlan(desktop.page)
  check('not on a computer', (await count(desktop.page, '.home-tip')) === 0)
  await desktop.context.close()

  const installed = await newPage({
    userAgent: iphoneSafari,
    init: () => Object.defineProperty(navigator, 'standalone', { get: () => true }),
  })
  await savePlan(installed.page)
  check('not once Gonna is on the Home Screen', (await count(installed.page, '.home-tip')) === 0)
  await installed.context.close()

  const demo = await newPage({
    userAgent: iphoneSafari,
    init: () => localStorage.setItem('gonna.mode', 'demo'),
  })
  await demo.page.goto(base)
  await demo.page.locator('.home-title').waitFor()
  check('not in the demo', (await count(demo.page, '.home-tip')) === 0)
  check(
    'the demo’s photos come from Gonna itself',
    demo.outside.length === 0,
    demo.outside.join(' | '),
  )
  await demo.context.close()
}

await browser.close()
console.log(failures ? `\n${failures} FAILED` : '\nAll privacy checks passed')
process.exit(failures ? 1 : 0)
