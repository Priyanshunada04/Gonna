// Demo click-through. Sections 3–7: /save?u=, Someday, naming, "Next week" on a past plan, bad links and a blocked clipboard.
import {
  base,
  reel,
  seedSuggestions,
  check,
  snap,
  text,
  hasNotification,
  onHome,
  setClock,
  homeRowTime,
  momentWhen,
  chips,
  lastPlan,
  newPage,
} from './lib.mjs'

export async function run() {
  // ---------- 3. /save?u= → default suggestion → skip
  {
    console.log('\n== /save?u= (skip details)')
    const { context, page, errors } = await newPage()
    await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
    check(
      'opens on "When do you want to go?"',
      (await text(page, 'h1')) === 'When do you want to go?',
    )
    check(
      'same suggestions as in-app',
      JSON.stringify(await chips(page)) === JSON.stringify(seedSuggestions),
    )
    await page.getByRole('button', { name: 'This weekend' }).click()
    check(
      'This weekend on a Sunday is today',
      (await text(page, '.when-hint')) === 'Sun, Nov 15, 8 AM · free until 1 PM',
      await text(page, '.when-hint'),
    )
    await page.getByRole('button', { name: /Today 8 AM/ }).click()
    await snap(page, 'when-screen-shared')
    await page.getByRole('button', { name: 'Save the plan' }).click()
    check(
      'save confirmation',
      (await text(page, '.saved-note')) ===
        'Saved for Sun, Nov 15, 8 AM. I’ll check in at 7:30 AM.',
      await text(page, '.saved-note'),
    )
    check(
      '?u= dropped from the URL',
      new URL(page.url()).pathname === '/' && !page.url().includes('u='),
    )
    await page.getByRole('button', { name: 'Skip for now' }).click()
    check('"Skip for now" returns to Home (not the moment card)', await onHome(page))
    await setClock(page, '2026-11-15T07:40')
    check(
      'notification title (no details)',
      (await text(page, '.notification h2')) === 'Instagram reel this morning?',
      await text(page, '.notification h2'),
    )
    check(
      'notification body leaves out unknown area',
      (await text(page, '.notification p')) === 'You saved this today · you’re free until 1 PM',
      await text(page, '.notification p'),
    )
    await snap(page, 'notification-undetailed')
    await page.locator('.notification').click()
    check(
      'moment placeholder links to reel',
      (await page.locator('a.moment-image.no-image').getAttribute('href')) === reel,
    )
    check('moment shows FREE UNTIL 1 PM', (await text(page, '.moment-meta')).includes('1 PM'))
    await page.getByRole('button', { name: 'Close' }).click()
    const row = page.locator('.plan-row', { hasText: 'Instagram reel' })
    check('home row with link icon', (await row.locator('.plan-placeholder').count()) === 1)
    check(
      'home row meta: the link itself',
      (await row.locator('small').innerText()) === 'instagram.com/reel/C8xAbc123',
      await row.locator('small').innerText(),
    )
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  // ---------- 4. Someday: no date, no check-in, no notification
  {
    console.log('\n== Someday')
    const { context, page, errors } = await newPage()
    await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
    await page.getByRole('button', { name: 'Someday' }).click()
    check(
      'hint explains Someday',
      (await text(page, '.when-hint')) ===
        'No date, so no check-ins. It waits under Someday on Home.',
    )
    await page.getByRole('button', { name: 'Save the plan' }).click()
    check(
      'confirmation without a time',
      (await text(page, '.saved-note')) === 'Saved for someday. No date, so no check-ins.',
      await text(page, '.saved-note'),
    )
    check('stored with no date', (await lastPlan(page)).when === null)
    await page.getByRole('button', { name: 'Skip for now' }).click()
    check('back on Home', await onHome(page))
    check(
      'listed under Someday, not Coming up',
      (await page
        .locator('.coming-up.someday .plan-row', { hasText: 'Instagram reel' })
        .count()) === 1 &&
        (await page
          .locator('.coming-up:not(.someday) .plan-row', { hasText: 'Instagram reel' })
          .count()) === 0,
    )
    await snap(page, 'home-someday')
    for (const time of ['2026-11-15T10:10', '2026-11-16T09:00', '2026-11-20T18:00']) {
      await setClock(page, time)
      check(`no notification at ${time}`, !(await hasNotification(page)))
    }
    await page.locator('.coming-up.someday .plan-row').click()
    check('moment card says Someday', (await momentWhen(page)) === 'Someday')
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  // ---------- 5. /save?u= → name it; back from the when screen
  {
    console.log('\n== /save?u= (name it; back navigation)')
    const { context, page, errors } = await newPage()
    await page.goto(`${base}/save?u=${encodeURIComponent(reel)}`)
    await page.getByRole('button', { name: 'Go back' }).click()
    check('back opens link screen, prefilled', (await page.inputValue('#reel-link')) === reel)
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Save the plan' }).click()
    const nameField = await page.locator('.name-form input').evaluate((input) => ({
      autocomplete: input.getAttribute('autocomplete'),
      autocorrect: input.getAttribute('autocorrect'),
      name: input.name,
      id: input.id,
    }))
    check(
      'name field opts out of contact autofill',
      nameField.autocomplete === 'off' &&
        nameField.autocorrect === 'off' &&
        !/name/i.test(`${nameField.name} ${nameField.id}`),
      JSON.stringify(nameField),
    )
    await page.fill('.name-form input', 'Taco spot in the Mission')
    await page.getByRole('button', { name: 'Save name' }).click()
    check('"Save name" returns to Home (not the moment card)', await onHome(page))
    check(
      'home lists the named plan',
      (await page.locator('.plan-row', { hasText: 'Taco spot in the Mission' }).count()) === 1,
    )
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  // ---------- 6. "Next week" on a plan that has already passed
  {
    console.log('\n== Next week on a past plan')
    const { context, page, errors } = await newPage()
    await page.goto(base)
    await setClock(page, '2026-12-10T09:00')
    check('no notification when nothing is due', !(await hasNotification(page)))
    await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
    check('moment WHEN before push', (await momentWhen(page)) === 'Thu, Nov 19, 6 PM')
    await page.getByRole('button', { name: 'Next week' }).click()
    const row = await homeRowTime(page, 'SFMOMA student night')
    // Event → evenings; Thu Dec 17 is free after the 12:30–2 PM calc class.
    check('pushed a week past now, into a free evening', row === 'Thu, Dec 17, 5 PM', row)
    await page.locator('.plan-row', { hasText: 'SFMOMA student night' }).click()
    check('moment card matches Home', (await momentWhen(page)) === row)
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  // ---------- 7. Edge cases: bad ?u=, clipboard blocked
  {
    console.log('\n== Edge cases')
    const { context, page, errors } = await newPage({ clipboard: false })
    await page.goto(`${base}/save?u=${encodeURIComponent('javascript:alert(1)')}`)
    check(
      'unsafe ?u= falls back to empty link screen',
      (await page.inputValue('#reel-link')) === '',
    )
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
    check(
      'Enter submits to the when screen',
      (await text(page, 'h1')) === 'When do you want to go?',
    )
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }
}
