// Phase 4's new views for `snapshots.mjs`: the first run's steps, Settings and its confirm,
// the privacy note, the Home Screen tip, names and links, a rename in the calendar, and the
// failure states. Real mode at Mon, Dec 7, 2026, 9 AM, except the demo's Settings.
import { readFile } from 'node:fs/promises'
import { base, realSave, reel, toDetails, uploadPhoto } from './views.mjs'

const linkedin = 'https://www.linkedin.com/posts/someone_activity-7312345678'
const iphoneSafari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'
const firstRunDone = (page) =>
  page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
const button = (page, name) => page.getByRole('button', { name, exact: true })
const field = (value) => ({ value, source: value, confidence: value ? 0.9 : 0 })
const noName = {
  name: field(''),
  type: field('bakery'),
  area: field('Mission'),
  hours: field(''),
  cost: field(''),
  dates: field(''),
}
// The screenshot step with a picture, its read answered by `reply` ({ status, body, headers }).
async function readFails(page, reply) {
  await page.route('**/api/analyze-reel', (route) =>
    route.fulfill({
      status: reply.status,
      headers: reply.headers ?? {},
      contentType: 'application/json',
      body: JSON.stringify(reply.body ?? { error: 'The screenshot could not be read.' }),
    }),
  )
  await firstRunDone(page)
  await toDetails(page)
  await page.getByRole('button', { name: /Add a screenshot/ }).click()
  await page.setInputFiles('input[type=file]', {
    name: 'reel.jpg',
    mimeType: 'image/jpeg',
    buffer: await readFile(uploadPhoto),
  })
  await button(page, 'Continue').click()
  await page.locator('.ai-failure').waitFor()
}
const openSettings = async (page) => {
  await page.goto(base)
  await button(page, 'Settings').click()
  await page.locator('.settings-content').waitFor()
}

export const phase4Real = {
  'onboarding-week': async ({ page }) => {
    await page.goto(base)
    await button(page, 'Set up my week').click()
  },
  'onboarding-save': async ({ page }) => {
    await page.goto(base)
    await button(page, 'Set up my week').click()
    await button(page, 'Skip').click()
  },
  settings: async ({ page }) => {
    await firstRunDone(page)
    await openSettings(page)
  },
  'settings-delete-confirm': async ({ page }) => {
    await firstRunDone(page)
    await openSettings(page)
    await button(page, 'Delete all my data').click()
    await page.getByRole('alertdialog').waitFor()
  },
  privacy: async ({ page }) => {
    await firstRunDone(page)
    await openSettings(page)
    await button(page, 'Privacy').click()
  },
  'privacy-storage': async ({ page }) => {
    await page.addInitScript(
      (ua) => Object.defineProperty(navigator, 'userAgent', { get: () => ua }),
      iphoneSafari,
    )
    await realSave(page)
    await button(page, 'Why?').click()
    await page.locator('#privacy-storage').waitFor()
  },
  'home-screen-tip': async ({ page }) => {
    await page.addInitScript(
      (ua) => Object.defineProperty(navigator, 'userAgent', { get: () => ua }),
      iphoneSafari,
    )
    await realSave(page)
    await page.locator('.home-tip').waitFor()
  },
  'home-unnamed-plan': async ({ page }) => {
    await realSave(page)
    // Reopened, so the save's toast isn't in the picture.
    await page.goto(base)
    await page.locator('.plan-row').waitFor()
  },
  'saved-not-a-reel': async ({ page }) => {
    await firstRunDone(page)
    await page.goto(`${base}/save?u=${encodeURIComponent(linkedin)}`)
    await button(page, 'Save the plan').click()
  },
  'confirm-no-name-read': async ({ page }) => {
    await page.route('**/api/analyze-reel', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(noName) }),
    )
    await firstRunDone(page)
    await toDetails(page)
    await page.getByRole('button', { name: /Add a screenshot/ }).click()
    await page.setInputFiles('input[type=file]', {
      name: 'reel.jpg',
      mimeType: 'image/jpeg',
      buffer: await readFile(uploadPhoto),
    })
    await button(page, 'Continue').click()
    await button(page, 'Save details').waitFor()
  },
  'calendar-renamed': async ({ page }) => {
    await firstRunDone(page)
    await toDetails(page)
    await Promise.all([page.waitForEvent('download'), button(page, 'Add to calendar').click()])
    await page.getByRole('textbox', { name: 'What is it?' }).fill('Butter & Crumble')
    await button(page, 'Save name').click()
    // Reopened, so the toasts aren't in the picture.
    await page.goto(base)
    await page.locator('.calendar-update').waitFor()
  },
  'screenshot-offline': async ({ page }) => {
    await firstRunDone(page)
    await toDetails(page)
    await page.getByRole('button', { name: /Add a screenshot/ }).click()
    await page.setInputFiles('input[type=file]', {
      name: 'reel.jpg',
      mimeType: 'image/jpeg',
      buffer: await readFile(uploadPhoto),
    })
    await page.context().setOffline(true)
    await page.waitForFunction(() => !navigator.onLine)
    await page.locator('#screenshot-hint').waitFor()
  },
  'screenshot-ai-down': async ({ page }) => readFails(page, { status: 503 }),
  'screenshot-unreadable': async ({ page }) => readFails(page, { status: 400 }),
  'screenshot-too-many-tries': async ({ page }) =>
    readFails(page, { status: 429, headers: { 'Retry-After': '1650' } }),
  'my-week-failed': async ({ page }) => {
    await page.route('**/api/parse-week', (route) =>
      route.fulfill({ status: 502, contentType: 'application/json', body: '{}' }),
    )
    await firstRunDone(page)
    await page.goto(base)
    await button(page, 'My week').click()
    if (!(await page.locator('#week-text').count()))
      await button(page, 'or type it instead').click()
    await page.fill('#week-text', 'Gym Monday 7 to 8')
    await button(page, 'Read my week').click()
    await button(page, 'Try again').waitFor()
  },
  'home-read-now': async ({ page }) => {
    await firstRunDone(page)
    await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
    await page.context().setOffline(true)
    await button(page, 'Save the plan').click()
    await button(page, 'Skip for now').click()
    await page.context().setOffline(false)
    await page.goto(base)
    await page.locator('.read-later').waitFor()
  },
  'home-storage-full': async ({ page }) => {
    await page.addInitScript(() => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key === 'gonna.real.plans' && String(value).length > 5)
          throw new DOMException('Quota exceeded', 'QuotaExceededError')
        return setItem.call(this, key, value)
      }
    })
    await firstRunDone(page)
    await toDetails(page)
    await button(page, 'Skip for now').click()
    await page.locator('.storage-full').waitFor()
    // The save's toast would differ in timing; wait for it to go.
    await page
      .locator('.toast')
      .waitFor({ state: 'detached', timeout: 10_000 })
      .catch(() => {})
  },
}

export const phase4Demo = {
  'demo-settings': async ({ page }) => openSettings(page),
}
