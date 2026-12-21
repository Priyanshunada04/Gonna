// Demo click-through. Section 8, part 3: Phase 4's My week fixes: a solid top bar, the
// grid's blocks named for screen readers and colored like the list (Gym orange) at the same
// height, and both buttons on "Here's what I heard" fully visible on a short phone.
import { myWeekReply, myWeekText } from '../../../src/lib/my-week.ts'
import { check, newPage } from './lib.mjs'
import { mockWeek, openMyWeek, tellWeek } from './week-lib.mjs'

export async function run() {
  console.log('\n== My week: grid names and colors, top bar, buttons')
  const { context, page, errors } = await newPage()
  await mockWeek(page, myWeekReply)
  await openMyWeek(page)
  const bar = await page
    .locator('.app-header')
    .evaluate((el) => getComputedStyle(el).backgroundColor)
  check('the top bar is solid', bar !== 'rgba(0, 0, 0, 0)', bar)

  // The grid is drawn on "Here's what I heard".
  await tellWeek(page, myWeekText)
  const grid = page.getByRole('region', { name: 'Your week at a glance' })
  check('the grid is a labelled region', (await grid.count()) === 1)
  const days = await grid
    .getByRole('list')
    .evaluateAll((lists) => lists.map((list) => list.getAttribute('aria-label')))
  check(
    'one list per day, Monday first',
    days.join() === 'Monday,Tuesday,Wednesday,Thursday,Friday,Saturday,Sunday',
    days.join(),
  )
  const names = await page
    .locator('.week-grid.drawn .event .visually-hidden')
    .evaluateAll((spans) => spans.map((span) => span.textContent.trim()))
  const blocks = await page.locator('.week-grid.drawn .event').count()
  check('every block has a name', names.length === blocks && names.every(Boolean), String(blocks))
  const monday = await grid
    .getByRole('list', { name: 'Monday' })
    .getByRole('listitem')
    .evaluateAll((items) => items.map((item) => item.textContent.trim()))
  check('a short block is named in full', monday.includes('Gym, 7 AM to 8 AM'), monday.join(' | '))
  const colors = await page.evaluate(() => {
    const color = (selector) => getComputedStyle(document.querySelector(selector)).backgroundColor
    return [color('.week-grid.drawn .event.gym'), color('.commitment-mark.gym')]
  })
  check(
    'Gym is the same color in the grid and the list',
    colors[0] === colors[1],
    colors.join(' / '),
  )
  const height = (await page.locator('.week-grid.drawn').boundingBox())?.height
  check('the grid keeps its height', height === 222, String(height))

  await page.setViewportSize({ width: 375, height: 667 })
  await page.locator('.content').evaluate((el) => (el.scrollTop = el.scrollHeight))
  const box = await page.locator('.content').boundingBox()
  for (const name of ['Looks right', 'Start over']) {
    const button = await page.getByRole('button', { name, exact: true }).boundingBox()
    check(
      `"${name}" fully visible at the end (iPhone SE)`,
      !!button && button.y >= box.y && button.y + button.height <= box.y + box.height,
      JSON.stringify({ button, box }),
    )
  }
  check('no page errors', errors.length === 0, errors.join(' | '))
  await context.close()
}
