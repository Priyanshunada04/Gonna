// The views `snapshots.mjs` captures (Phases 1–3): each is [name, how to get there] and
// starts from a fresh phone-sized page. Phase 4's are in views-phase4.mjs.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { myWeekText } from '../../src/lib/my-week.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
export const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
export const reel = 'https://www.instagram.com/reel/C8xAbc123/?igsh=xyz'
// The screenshot a view "uploads" for the AI to read (the read itself is mocked).
export const uploadPhoto = path.join(here, 'fixtures/museum.jpg')

export const setClock = async (page, value) => {
  await page.locator('.demo-clock').click()
  await page.fill('.clock-sheet input[type=datetime-local]', value)
  await page.getByRole('button', { name: 'Set demo time' }).click()
}
export const toDetails = async (page) => {
  await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
  await page.getByRole('button', { name: 'Save the plan' }).click()
}
export const toConfirm = async (page) => {
  await toDetails(page)
  await page.getByRole('button', { name: /Add a screenshot/ }).click()
  await page.setInputFiles('input[type=file]', {
    name: 'reel.jpg',
    mimeType: 'image/jpeg',
    buffer: await readFile(uploadPhoto),
  })
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.getByRole('button', { name: 'Save details' }).waitFor()
}
export const openWeek = async (page) => {
  await page.goto(base)
  await page.getByRole('button', { name: 'My week', exact: true }).click()
}
export const tellWeek = async (page, words) => {
  if (!(await page.locator('#week-text').count()))
    await page.getByRole('button', { name: 'or type it instead' }).click()
  await page.fill('#week-text', words)
  await page.getByRole('button', { name: 'Read my week' }).click()
  await page.locator('.week-draft').waitFor()
}

// Each view: [name, how to get there]. Every one starts from a fresh page.
export const views = {
  home: async ({ page }) => page.goto(base),
  'save-link': async ({ page }) => {
    await page.goto(base)
    await page.getByRole('button', { name: 'Save a reel' }).click()
  },
  'save-link-filled': async ({ page }) => {
    await page.goto(base)
    await page.getByRole('button', { name: 'Save a reel' }).click()
    await page.fill('#reel-link', reel)
  },
  when: async ({ page }) => page.goto(`${base}/save?u=${encodeURIComponent(reel)}`),
  'when-someday': async ({ page }) => {
    await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
    await page.getByRole('button', { name: 'Someday' }).click()
  },
  details: async ({ page }) => toDetails(page),
  'details-name': async ({ page }) => {
    await toDetails(page)
    await page.fill('#plan-label', 'Taco spot in the Mission')
  },
  'add-screenshot': async ({ page }) => {
    await toDetails(page)
    await page.getByRole('button', { name: /Add a screenshot/ }).click()
  },
  confirm: async ({ page }) => toConfirm(page),
  'home-toast': async ({ page }) => {
    await toConfirm(page)
    await page.getByRole('button', { name: 'Save details' }).click()
  },
  'my-week': async ({ page }) => openWeek(page),
  'my-week-typing': async ({ page }) => {
    await openWeek(page)
    await page.getByRole('button', { name: 'or type it instead' }).click()
    await page.fill('#week-text', myWeekText)
  },
  'my-week-heard': async ({ page }) => {
    await openWeek(page)
    await tellWeek(page, myWeekText)
  },
  'demo-clock': async ({ page }) => {
    await page.goto(base)
    await page.locator('.demo-clock').click()
  },
}
export const seededOnly = {
  reschedule: async ({ page }) => {
    // Tue 10:30 AM is after a 10 AM closing.
    await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
    await page.getByRole('button', { name: /Tue 10:30 AM/ }).click()
    await page.getByRole('button', { name: 'Save the plan' }).click()
    await page.getByRole('button', { name: /Add a screenshot/ }).click()
    await page.setInputFiles('input[type=file]', {
      name: 'reel.jpg',
      mimeType: 'image/jpeg',
      buffer: await readFile(uploadPhoto),
    })
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Save details' }).click()
    await page.getByRole('button', { name: 'Keep my time' }).waitFor()
  },
  'lock-notification': async ({ page }) => {
    await page.goto(base)
    await setClock(page, '2026-11-19T17:40')
  },
  moment: async ({ page }) => {
    await page.goto(base)
    await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
  },
  'moment-no-picture': async ({ page }) => {
    await toDetails(page)
    await page.getByRole('button', { name: 'Skip for now' }).click()
    await page.locator('.plan-row', { hasText: 'Instagram reel' }).click()
  },
  'did-you-make-it': async ({ page }) => {
    await page.goto(base)
    await setClock(page, '2026-11-19T20:00')
  },
  'still-want': async ({ page }) => {
    await page.goto(base)
    for (let push = 2; push <= 3; push++) {
      await page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).click()
      await page.getByRole('button', { name: 'Next week' }).click()
    }
    await page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).click()
    // The "Moved …" toast from the last push would differ in timing; wait for it to go.
    await page
      .locator('.toast')
      .waitFor({ state: 'detached', timeout: 10_000 })
      .catch(() => {})
  },
  'my-week-clash': async ({ page }) => {
    await openWeek(page)
    await tellWeek(page, 'Midterm Thursday 5–7')
    await page.getByRole('button', { name: 'Looks right' }).click()
    await page.locator('.week-clash').waitFor()
  },
}

// Real mode (Phases 2 and 3), at fixed local times: Mon, Dec 7, 2026, 9 AM unless a view moves on.
export const realSave = async (page) => {
  await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
  await toDetails(page)
  await page.getByRole('button', { name: 'Skip for now' }).click()
  return JSON.parse(await page.evaluate(() => localStorage.getItem('gonna.real.plans'))).at(-1).when
}
export const reopenAt = async (page, local) => {
  await page.clock.setFixedTime(new Date(`${local}:00-08:00`))
  await page.goto(base)
  await page.locator('.home-title, .checkin-copy').first().waitFor()
}
export const minus20 = (when) => {
  const date = new Date(new Date(`${when}:00-08:00`).getTime() - 20 * 60_000 - 8 * 3_600_000)
  return date.toISOString().slice(0, 16)
}
export const realViews = {
  'first-run': async ({ page }) => page.goto(base),
  home: async ({ page }) => {
    await page.goto(base)
    await page.getByRole('button', { name: 'Skip setup' }).click()
  },
  'due-banner': async ({ page }) => reopenAt(page, minus20(await realSave(page))),
  // Saved for later today (Mon, Dec 7); the evening is missed and the app opens Tuesday.
  'did-you-make-it-next-day': async ({ page }) => {
    await realSave(page)
    await reopenAt(page, '2026-12-08T08:30')
  },
  // Phase 3: "Add to calendar" on the Saved step and the moment card, Home's offer of a moved
  // plan's new time, and /plan/<id> for a plan this browser doesn't have.
  'saved-add-to-calendar': async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
    await toDetails(page)
  },
  'moment-add-to-calendar': async ({ page }) => {
    await realSave(page)
    await page.locator('.plan-row').first().click()
  },
  'calendar-moved': async ({ page }) => {
    await realSave(page)
    await page.locator('.plan-row').first().click()
    await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Add to calendar', exact: true }).click(),
    ])
    await page.getByRole('button', { name: 'Next week' }).click()
    // Reopened, so the "Moved…" toast isn't in the picture.
    await page.goto(base)
    await page.locator('.calendar-update').waitFor()
  },
  'plan-not-on-this-phone': async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('gonna.firstRunDone', '1'))
    await page.goto(`${base}/plan/reel-not-here`)
    await page.locator('.plan-missing-content').waitFor()
  },
}
