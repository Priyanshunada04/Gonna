// Demo click-through. Sections 9–11: "Did you make it?", "Still want this?", the notification's "Not now" and My week from anywhere.
import {
  base,
  reel,
  check,
  snap,
  text,
  hasNotification,
  onHome,
  setClock,
  statLine,
  toastText,
  onlyOwnPictures,
  storedPlanById,
  lastPlan,
  saveViaLink,
  newPage,
} from './lib.mjs'

export async function run() {
  // ---------- 9. "Did you make it?" at 8 PM, and Home's real numbers
  {
    console.log('\n== Did you make it?')
    const { context, page, errors } = await newPage()
    await page.goto(base)
    check(
      'no seeded numbers',
      (await statLine(page)) === 'This month: 0 resolved · 0 went',
      await statLine(page),
    )
    await saveViaLink(page, /Tue 10:30 AM/)
    await page.getByRole('button', { name: 'Skip for now' }).click()
    await setClock(page, '2026-11-17T19:59')
    check('not before 8 PM', (await page.locator('.checkin-copy').count()) === 0)
    await setClock(page, '2026-11-17T20:00')
    check(
      'asks at 8 PM',
      (await text(page, '.checkin-copy h1')) === 'Did you make it to the plan from that reel?',
      await text(page, '.checkin-copy h1'),
    )
    check(
      'no thumbnail: the link icon, linking to the reel',
      (await page.locator('a.checkin-image.no-image').getAttribute('href')) === reel &&
        (await page.locator('.checkin-image img').count()) === 0,
    )
    check('only own pictures', await onlyOwnPictures(page))
    await snap(page, 'checkin-link')
    await page.getByRole('button', { name: 'Yes' }).click()
    check('back on Home', await onHome(page))
    check('Yes recorded', (await lastPlan(page)).outcome === 'went')
    check(
      'no longer coming up',
      (await page.locator('.plan-row', { hasText: 'Instagram reel' }).count()) === 0,
    )
    check(
      '1 resolved · 1 went',
      (await statLine(page)) === 'This month: 1 resolved · 1 went',
      await statLine(page),
    )

    // A seed plan with its own photo, in the evening.
    await setClock(page, '2026-11-19T19:59')
    check(
      'Thursday’s 6 PM plan not asked before 8 PM',
      (await page.locator('.checkin-copy').count()) === 0,
    )
    await setClock(page, '2026-11-19T20:00')
    check(
      'evening plan asked about',
      (await text(page, '.checkin-copy h1')) === 'Did you make it to SFMOMA student night?',
    )
    await page.getByRole('button', { name: 'Not now' }).click()
    check(
      'Not now: Home, nothing recorded',
      (await onHome(page)) && (await storedPlanById(page, 'sfmoma')).outcome === 'planned',
    )
    await setClock(page, '2026-11-19T20:05')
    check(
      'asked again later',
      (await text(page, '.checkin-copy h1')) === 'Did you make it to SFMOMA student night?',
    )
    check(
      'planned for this evening',
      (await text(page, '.checkin-image span')) === 'Planned for this evening',
    )
    check('its own photo', await onlyOwnPictures(page))
    await page.getByRole('button', { name: 'Not this time' }).click()
    check(
      'Not this time recorded',
      (await storedPlanById(page, 'sfmoma')).outcome === 'not-this-time',
    )
    check(
      '2 resolved · 1 went',
      (await statLine(page)) === 'This month: 2 resolved · 1 went',
      await statLine(page),
    )
    await setClock(page, '2026-11-19T21:30')
    check('not asked twice', (await page.locator('.checkin-copy').count()) === 0)
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  // ---------- 10. "Still want this?" after 3 pushes; Keep / Let it go
  {
    console.log('\n== Still want this?')
    const { context, page, errors } = await newPage()
    const openSutro = () => page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).click()
    await page.goto(base)
    // Let one plan go first, so the note has a real count.
    await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
    await page.getByRole('button', { name: 'Not anymore' }).click()
    check(
      'Not anymore: an Undo toast',
      (await toastText(page)) === 'Let go of SFMOMA student night.',
      await toastText(page),
    )
    await page.getByRole('button', { name: 'Undo' }).click()
    check(
      'Undo brings it back',
      (await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).count()) === 1 &&
        (await storedPlanById(page, 'sfmoma')).outcome === 'planned' &&
        (await statLine(page)) === 'This month: 0 resolved · 0 went',
    )
    await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
    await page.getByRole('button', { name: 'Not anymore' }).click()
    check(
      'Not anymore counts as resolved',
      (await statLine(page)) === 'This month: 1 resolved · 0 went',
    )
    // The seed trail has been pushed once; push it twice more.
    for (let push = 2; push <= 3; push++) {
      await openSutro()
      check(
        `push ${push}: normal moment card`,
        (await page.locator('.moment-actions').count()) === 1,
      )
      await page.getByRole('button', { name: 'Next week' }).click()
    }
    await openSutro()
    check(
      'asks on the moment card after 3 pushes',
      (await text(page, '.checkin-copy h1')) === 'You’ve moved this 3 times. Still want it?',
    )
    check(
      'says how long it has waited',
      (await text(page, '.checkin-copy p')) ===
        'Mount Sutro trail has been waiting in your plans since November 11.',
    )
    check('badge', (await text(page, '.still-photo span')) === 'Moved 3 times')
    check('its own photo', await onlyOwnPictures(page))
    check(
      'real count of plans let go',
      (await text(page, '.gentle-note')) === 'Letting go is fine. 1 plan cleared this month.',
      await text(page, '.gentle-note'),
    )
    const [keep, letGo] = await Promise.all(
      ['Keep', 'Let it go'].map((name) =>
        page.getByRole('button', { name, exact: true }).evaluate((button) => ({
          className: button.className,
          width: button.getBoundingClientRect().width,
          height: button.getBoundingClientRect().height,
        })),
      ),
    )
    check(
      'Keep and Let it go have equal weight',
      JSON.stringify(keep) === JSON.stringify(letGo),
      JSON.stringify([keep, letGo]),
    )
    await snap(page, 'still-want')
    await page.getByRole('button', { name: 'Keep', exact: true }).click()
    check('Keep shows the moment card', (await page.locator('.moment-actions').count()) === 1)
    check('still planned', (await storedPlanById(page, 'sutro')).outcome === 'planned')
    await page.getByRole('button', { name: 'Close' }).click()
    await openSutro()
    check(
      'not asked again until the next push',
      (await page.locator('.moment-actions').count()) === 1,
    )
    await page.getByRole('button', { name: 'Next week' }).click()
    await openSutro()
    check(
      'asked again after another push',
      (await text(page, '.checkin-copy h1')) === 'You’ve moved this 4 times. Still want it?',
    )
    await page.getByRole('button', { name: 'Decide later' }).click()
    check(
      'Decide later: Home, nothing recorded',
      (await onHome(page)) && (await storedPlanById(page, 'sutro')).outcome === 'planned',
    )
    await openSutro()
    await page.getByRole('button', { name: 'Let it go' }).click()
    check('Let it go returns to Home', await onHome(page))
    check(
      'with an Undo toast',
      (await toastText(page)) === 'Let go of Mount Sutro trail.' &&
        (await page.getByRole('button', { name: 'Undo' }).count()) === 1,
      await toastText(page),
    )
    check(
      'archived: off Home',
      (await page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).count()) === 0,
    )
    check('recorded as let go', (await storedPlanById(page, 'sutro')).outcome === 'released')
    check(
      'counts as resolved',
      (await statLine(page)) === 'This month: 2 resolved · 0 went',
      await statLine(page),
    )
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  // ---------- 11. The notification's "Not now", and My week from anywhere
  {
    console.log('\n== Not now on the notification; My week from every screen')
    const { context, page, errors } = await newPage()
    await page.goto(base)
    await setClock(page, '2026-11-19T17:40')
    check('notification shown', await hasNotification(page))
    check(
      'no decorative camera button',
      (await page.locator('.lock-screen button').allInnerTexts()).every((label) => label.trim()),
    )
    await page.getByRole('button', { name: 'Not now' }).click()
    check(
      'Not now: Home, nothing recorded',
      (await onHome(page)) && (await storedPlanById(page, 'sfmoma')).outcome === 'planned',
    )
    // From the moment card to My week and back.
    await page.locator('.plan-row', { hasText: 'Mount Sutro trail' }).click()
    await page.getByRole('button', { name: 'My week', exact: true }).click()
    check('My week opens', (await text(page, 'h1')) === 'Make space for the things you saved.')
    await page.getByRole('button', { name: 'Go back' }).click()
    check('back returns where you were', (await page.locator('.moment-actions').count()) === 1)
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }
}
