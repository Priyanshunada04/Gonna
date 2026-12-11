// My week helpers for the demo click-through: parse-week replies and mocks, opening My week
// and telling it a week.
import { base, text } from './lib.mjs'
export const answer = (label, set = {}) => ({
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
export const update = (reply) => ({
  mode: 'update',
  commitments: [],
  remove: [],
  change: [],
  question: null,
  ...reply,
})
// Answers POST /api/parse-week with `reply` (or a status), keeping each request body.
export async function mockWeek(page, reply, status = 200) {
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
export async function openMyWeek(page) {
  await page.goto(base)
  await page.getByRole('button', { name: 'My week', exact: true }).click()
}
// Voice is first; typing is behind "or type it instead" (or shown directly without voice).
export async function tellWeek(page, words) {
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
export const looksRight = (page) => page.getByRole('button', { name: 'Looks right' })
export const rowText = (page, title) =>
  page.locator('.commitment-row', { hasText: title }).first().locator('small').innerText()
export const storedWeek = (page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('gonna.demo.commitments')))
export const storedPlan = (page, id) =>
  page.evaluate(
    (planId) =>
      JSON.parse(localStorage.getItem('gonna.demo.plans')).find(({ id }) => id === planId),
    id,
  )
