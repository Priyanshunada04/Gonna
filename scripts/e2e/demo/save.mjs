// Demo click-through. Sections 1–2: Home → "Save a reel" with screenshot details, and details that clash with the chosen time.
import {
  base,
  reel,
  analysis,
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
  statLine,
  toastText,
  onlyOwnPictures,
  lastPlan,
  saveViaLink,
  addScreenshot,
  newPage,
} from './lib.mjs'

export async function run() {
  // ---------- 1. In-app: Home → Save a reel → paste link → free time → screenshot details
  {
    console.log('\n== In-app "Save a reel" (paste link, free time, screenshot details)')
    const { context, page, errors } = await newPage()
    await page.goto(base)
    await page.getByRole('button', { name: 'Save a reel' }).click()
    check('headline kept', (await text(page, 'h1')) === 'Turn a save into a plan.')
    check(
      'helper text',
      (await text(page, '.intro')) === 'Paste the reel link from Instagram (Share → Copy link).',
    )
    check(
      'no screenshot upload on this screen',
      (await page.locator('input[type=file]').count()) === 0,
    )
    const continueBtn = page.getByRole('button', { name: 'Continue' })
    check('Continue disabled with no link', await continueBtn.isDisabled())
    await snap(page, 'link-screen-empty')

    await page.fill('#reel-link', 'not a link')
    check('Continue disabled for invalid text', await continueBtn.isDisabled())
    check(
      'invalid note says what to do',
      (await text(page, '#reel-link-note')) ===
        'That isn’t a link yet. In Instagram, tap Share → Copy link, then Paste.',
    )
    check(
      'and Continue says why it’s disabled',
      (await text(page, '#continue-hint')) === 'Paste a reel link to continue.',
    )

    await page.fill('#reel-link', '')
    await page.evaluate((value) => navigator.clipboard.writeText(value), reel)
    await page.getByRole('button', { name: 'Paste' }).click()
    // The clipboard read is async; wait for it to land.
    await page
      .waitForFunction((value) => document.querySelector('#reel-link')?.value === value, reel, {
        timeout: 3000,
      })
      .catch(() => {})
    check('Paste fills field from clipboard', (await page.inputValue('#reel-link')) === reel)
    check('Continue enabled for valid link', await continueBtn.isEnabled())
    await continueBtn.click()

    check(
      'goes to "When do you want to go?"',
      (await text(page, 'h1')) === 'When do you want to go?',
    )
    const suggested = await chips(page)
    check(
      'three free-time suggestions from My week',
      JSON.stringify(suggested) === JSON.stringify(seedSuggestions),
      suggested.join(' | '),
    )
    check(
      'This weekend and Someday kept',
      (await page.getByRole('button', { name: 'This weekend' }).count()) === 1 &&
        (await page.getByRole('button', { name: 'Someday' }).count()) === 1,
    )
    await snap(page, 'when-screen-in-app')

    // Back keeps the link; Continue again.
    await page.getByRole('button', { name: 'Go back' }).click()
    check('back to link screen keeps link', (await page.inputValue('#reel-link')) === reel)
    await continueBtn.click()

    await page.getByRole('button', { name: /Tue 10:30 AM/ }).click()
    check(
      'hint spells out the choice',
      (await text(page, '.when-hint')) === 'Tue, Nov 17, 10:30 AM · free until 12:30 PM',
      await text(page, '.when-hint'),
    )
    await page.getByRole('button', { name: 'Save the plan' }).click()
    check('no notification after saving', !(await hasNotification(page)))
    check(
      'save confirmation with check-in time',
      (await text(page, '.saved-note')) ===
        'Saved for Tue, Nov 17, 10:30 AM. I’ll check in at 10 AM.',
      await text(page, '.saved-note'),
    )
    check('the Saved step asks "What is it?"', (await text(page, 'h1')) === 'What is it?')
    check('with nothing filled in', (await page.inputValue('#plan-label')) === '')
    const savedNow = await lastPlan(page)
    check(
      'plan saved into the free window',
      savedNow?.title === '' &&
        savedNow?.when === '2026-11-17T10:30' &&
        savedNow?.freeUntil === '12:30',
      JSON.stringify({ when: savedNow?.when, freeUntil: savedNow?.freeUntil }),
    )
    await snap(page, 'details-step')

    await addScreenshot(page)
    check(
      'confirm prefilled from analysis',
      (await page.inputValue('input[aria-label=Name]')) === 'Tartine Manufactory',
    )
    check(
      'type shown as a category',
      (await page.inputValue('input[aria-label=Type]')) === 'Bakery',
    )
    await snap(page, 'confirm-details')
    await page.getByRole('button', { name: 'Save details' }).click()

    // Tue 10:30 AM fits a bakery open 8–5: no "Move to …?" prompt.
    check(
      'fitting time: no reschedule prompt',
      (await page.getByText('Keep my time').count()) === 0,
    )
    check('"Save details" returns to Home (not the moment card)', await onHome(page))
    check(
      'home row meta from details',
      (await page
        .locator('.plan-row', { hasText: 'Tartine Manufactory' })
        .locator('small')
        .innerText()) === 'Bakery · Mission',
    )

    const stored = await page.evaluate(async () => {
      const plan = JSON.parse(localStorage.getItem('gonna.demo.plans')).at(-1)
      const image = new Image()
      image.src = plan.image
      await image.decode().catch(() => {})
      const base64 = plan.image.split(',')[1] ?? ''
      return {
        prefix: plan.image.slice(0, 23),
        bytes: Math.floor((base64.length * 3) / 4),
        width: image.naturalWidth,
        hours: plan.hours,
      }
    })
    check(
      'thumbnail is a JPEG data URL',
      stored.prefix === 'data:image/jpeg;base64,',
      stored.prefix,
    )
    check('thumbnail ≤ 60 KB', stored.bytes <= 60 * 1024, `${(stored.bytes / 1024).toFixed(1)} KB`)
    check('thumbnail ~400px wide', stored.width > 0 && stored.width <= 400, `${stored.width}px`)
    check('opening hours kept with the plan', stored.hours === '8 AM–5 PM', stored.hours)

    // The notification only comes in the 30 minutes before the plan.
    await setClock(page, '2026-11-17T09:30')
    check('no notification 60 min before', !(await hasNotification(page)))
    await setClock(page, '2026-11-17T10:10')
    check(
      'notification 20 min before: title',
      (await text(page, '.notification h2')) === 'Tartine Manufactory this morning?',
      await text(page, '.notification h2'),
    )
    check(
      'notification body',
      (await text(page, '.notification p')) ===
        'You saved this Sunday · Mission · you’re free until 12:30 PM',
      await text(page, '.notification p'),
    )
    await snap(page, 'notification-detailed')

    await page.locator('.notification').click()
    check(
      'moment card shows thumbnail',
      (await page.locator('.moment-image img').getAttribute('src'))?.startsWith('data:image/jpeg'),
    )
    check(
      'moment links to reel',
      (await page.getByRole('link', { name: /Open original reel/ }).getAttribute('href')) === reel,
    )

    // "Next week": the first free window that fits, at least 7 days later; Home says when.
    const before = await momentWhen(page)
    check('moment WHEN before push', before === 'Tue, Nov 17, 10:30 AM', before)
    await page.getByRole('button', { name: 'Next week' }).click()
    check(
      'Home says where the plan moved',
      (await toastText(page)) === 'Moved Tartine Manufactory to Tue, Nov 24, 10:30 AM.',
      await toastText(page),
    )
    const rowAfter = await homeRowTime(page, 'Tartine Manufactory')
    check('Home row shows the new date', rowAfter === 'Tue, Nov 24, 10:30 AM', rowAfter)
    await snap(page, 'home-after-push')
    await page.locator('.plan-row', { hasText: 'Tartine Manufactory' }).click()
    check('moment card matches Home after push', (await momentWhen(page)) === rowAfter)
    await page.getByRole('button', { name: 'Close' }).click()
    check('never more than one toast', (await page.locator('.toast').count()) <= 1)
    check('pictures are only thumbnails or seed photos', await onlyOwnPictures(page))

    // 8 PM on the plan's day: "Did you make it?", with the plan's own thumbnail.
    await setClock(page, '2026-11-24T20:00')
    check(
      'check-in at 8 PM on the plan’s day',
      (await text(page, '.checkin-copy h1')) === 'Did you make it to Tartine Manufactory?',
      await text(page, '.checkin-copy h1'),
    )
    check(
      'check-in shows the plan’s thumbnail',
      (await page.locator('.checkin-image img').getAttribute('src'))?.startsWith('data:image/jpeg'),
    )
    check(
      'says when it was planned',
      (await text(page, '.checkin-image span')) === 'Planned for this morning',
    )
    await snap(page, 'checkin-thumbnail')
    await page.getByRole('button', { name: 'Yes' }).click()
    check('Yes returns to Home', await onHome(page))
    check(
      'Yes counts as went',
      (await statLine(page)) === 'This month: 1 resolved · 1 went',
      await statLine(page),
    )
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  // ---------- 2. Details that clash with the chosen time: "closes at …. Move to …?"
  {
    console.log('\n== Clashing details (Move / Keep my time)')
    const { context, page, errors } = await newPage({ hours: '7 AM–10 AM' })
    // Tuesday 10:30 AM is after a 10 AM closing.
    await saveViaLink(page, /Tue 10:30 AM/)
    await addScreenshot(page)
    await page.getByRole('button', { name: 'Save details' }).click()
    check(
      'clash headline',
      (await text(page, 'h1')) === 'Tartine Manufactory closes at 10 AM.',
      await text(page, 'h1'),
    )
    check(
      'offers the best fitting time',
      (await text(page, '.reschedule-question')) === 'Move to Today 8 AM?',
      await text(page, '.reschedule-question'),
    )
    await snap(page, 'reschedule-prompt')
    await page.getByRole('button', { name: 'Move', exact: true }).click()
    check('"Move" returns to Home', await onHome(page))
    check(
      'Home says where it moved',
      (await toastText(page)) === 'Moved Tartine Manufactory to Sun, Nov 15, 8 AM.',
      await toastText(page),
    )

    // Same again, but keep the time.
    await saveViaLink(page, /Tue 10:30 AM/)
    await addScreenshot(page)
    await page.getByRole('button', { name: 'Save details' }).click()
    check(
      'clash prompt shown again',
      (await text(page, 'h1')) === 'Tartine Manufactory closes at 10 AM.',
    )
    await page.getByRole('button', { name: 'Keep my time' }).click()
    check('"Keep my time" returns to Home', await onHome(page))
    check(
      'and confirms the time',
      (await toastText(page)) === 'Saved for Tue, Nov 17, 10:30 AM.',
      await toastText(page),
    )
    const kept = await lastPlan(page)
    check('time kept', kept.when === '2026-11-17T10:30', kept.when)
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }
}
