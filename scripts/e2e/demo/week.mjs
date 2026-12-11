// Demo click-through. Section 8, part 1: My week (parse-week mocked): a whole week, answers, Looks right, clashes.
import { myWeekReply, myWeekText } from '../../../src/lib/my-week.ts'
import { check, snap, text, homeRowTime, toastText, browser, newPage } from './lib.mjs'
import {
  answer,
  update,
  mockWeek,
  openMyWeek,
  tellWeek,
  looksRight,
  rowText,
  storedWeek,
  storedPlan,
} from './week-lib.mjs'

export async function run() {
  // ---------- 8. My week: tell it your week (parse-week mocked), answer, Looks right, clashes

  {
    console.log('\n== My week: your whole week')
    const { context, page, errors } = await newPage()
    const requests = await mockWeek(page, myWeekReply)
    await openMyWeek(page)
    check(
      'asks for your week',
      (await text(page, '.week-intro .intro')) ===
        'Tell me your week, the way you’d say it to a friend.',
    )
    check(
      'Read my week disabled when empty, and says why',
      (await page.getByRole('button', { name: 'Read my week' }).isDisabled()) &&
        (await text(page, '#read-hint')) === 'Say or type your week first.',
    )
    check(
      'hint for a week that exists',
      // A word joiner keeps "2–4" on one line.
      (await text(page, '#week-hint')).replace(/\u2060/g, '') ===
        'Tell me what changed, e.g. Midterm Thursday 2–4',
    )
    await snap(page, 'my-week')
    await tellWeek(page, myWeekText)
    check('heading', (await text(page, 'h1')) === 'Here’s what I heard.', await text(page, 'h1'))
    check(
      'sends the text, the demo date and the current week',
      requests[0]?.text === myWeekText &&
        requests[0]?.today === '2026-11-15' &&
        requests[0]?.current.length === 11,
      JSON.stringify({ today: requests[0]?.today, current: requests[0]?.current.length }),
    )
    const events = await page.locator('.week-grid.drawn .event').count()
    check('grid drawn from the reply (16 day slots)', events === 16, String(events))
    check('one question', (await text(page, '.clarify-card h3')) === myWeekReply.question.text)
    check('three answers', (await page.locator('.clarify-card .chip').count()) === 3)
    check(
      'asked-about row highlighted',
      (await page.locator('.commitment-row.is-changed b').allInnerTexts()).join() === 'Busy',
    )
    check('a label question doesn’t block Looks right', await looksRight(page).isEnabled())
    await page.getByRole('button', { name: 'Class', exact: true }).click()
    check(
      'answer applied to the Wednesday block',
      (await page.locator('.commitment-row.is-changed b').innerText()) === 'Class' &&
        (await page.locator('.commitment-row.is-changed small').innerText()) ===
          'Wed · 1:00 PM–3:00 PM',
    )
    await snap(page, 'week-heard')
    await looksRight(page).click()
    check('back on My week', (await text(page, 'h1')) === 'Make space for the things you saved.')
    check('confirms', (await toastText(page)) === 'Week updated.', await toastText(page))
    check(
      'text cleared',
      !(await page.locator('#week-text').count()) || (await page.inputValue('#week-text')) === '',
    )
    const week = await storedWeek(page)
    check('eleven commitments saved', week.length === 11, String(week.length))
    check(
      'Wednesday 1–3 saved as Class',
      week.some(
        (item) =>
          item.title === 'Class' &&
          item.kind === 'class' &&
          item.days.join() === '3' &&
          item.start === '13:00',
      ),
    )
    check(
      'no clash: the plans fit the same week',
      (await page.locator('.week-clash').count()) === 0,
    )
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  {
    console.log('\n== My week: a change, this week only, and a clash you move')
    const { context, page, errors } = await newPage()
    const midterm = {
      title: 'Midterm',
      type: 'class',
      days: [4],
      start: '17:00',
      end: '19:00',
      date: '2026-11-19',
      skip: [],
    }
    await mockWeek(
      page,
      update({
        commitments: [midterm],
        question: {
          kind: 'repeat',
          text: 'No gym just this Wednesday, or every Wednesday?',
          target: 'week-0',
          answers: [
            answer('Just this Wednesday', { skip: ['2026-11-18'] }),
            answer('Every Wednesday', { days: [1, 5] }),
            answer('Keep gym'),
          ],
        },
      }),
    )
    await openMyWeek(page)
    await tellWeek(page, 'Midterm Thursday 5–7, no gym Wednesday')
    check(
      'says only the changes are shown',
      (await text(page, '.intro')).startsWith('Only what you changed.'),
    )
    check('this-week-or-every-week needs an answer first', await looksRight(page).isDisabled())
    check('says why', (await text(page, '.answer-first')) === 'Pick an answer first.')
    check(
      'one-off shown with its date',
      (await rowText(page, 'Midterm')) === 'Thu, Nov 19 · 5:00 PM–7:00 PM',
    )
    check(
      'new row tagged',
      (await page.locator('.commitment-row', { hasText: 'Midterm' }).locator('em').innerText()) ===
        'New',
    )
    await page.getByRole('button', { name: 'Just this Wednesday' }).click()
    check('Looks right enabled after answering', await looksRight(page).isEnabled())
    check(
      'gym skips just this Wednesday',
      (await rowText(page, 'Gym')) === 'Mon, Wed, Fri · 7:00 AM–8:00 AM · not Wed, Nov 18',
      await rowText(page, 'Gym'),
    )
    check(
      'changed row tagged',
      (await page.locator('.commitment-row', { hasText: 'Gym' }).locator('em').innerText()) ===
        'Changed',
    )
    await snap(page, 'week-change')
    await looksRight(page).click()
    check(
      'asks about the plan that now clashes',
      (await text(page, '.week-clash h3')) ===
        'SFMOMA student night clashes with Midterm. Move to Today 5 PM?',
      await text(page, '.week-clash h3'),
    )
    check(
      'with the window',
      (await text(page, '.week-clash p')) === 'Sun, Nov 15, 5 PM · free until 10 PM',
    )
    check(
      'clash card in view',
      await page.locator('.week-clash').evaluate((card) => {
        const box = card.getBoundingClientRect()
        const screen = card.closest('.screen').getBoundingClientRect()
        return box.top >= screen.top && box.bottom <= screen.bottom
      }),
    )
    check(
      'plan not moved before asking',
      (await storedPlan(page, 'sfmoma')).when === '2026-11-19T18:00',
    )
    await snap(page, 'week-clash')
    await page.getByRole('button', { name: 'Move', exact: true }).click()
    check('clash card gone', (await page.locator('.week-clash').count()) === 0)
    check(
      'says where it moved',
      (await toastText(page)) === 'Moved SFMOMA student night to Sun, Nov 15, 5 PM.',
      await toastText(page),
    )
    const moved = await storedPlan(page, 'sfmoma')
    check(
      'plan moved',
      moved.when === '2026-11-15T17:00' && moved.freeUntil === '22:00',
      moved.when,
    )
    const week = await storedWeek(page)
    check(
      'gym skip saved',
      JSON.stringify(week.find(({ id }) => id === 'week-0').skip) === '["2026-11-18"]',
    )
    check(
      'midterm saved as a one-off',
      week.some((item) => item.title === 'Midterm' && item.date === '2026-11-19'),
    )
    await page.getByRole('button', { name: 'Go back' }).click()
    check(
      'Home shows the new time',
      (await homeRowTime(page, 'SFMOMA student night')) === 'Sun, Nov 15, 5 PM',
    )
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  {
    console.log('\n== My week: a vague time, and a clash you keep')
    const { context, page, errors } = await newPage()
    await mockWeek(
      page,
      update({
        commitments: [
          { title: 'Work', type: 'shift', days: [6], start: '', end: '', date: '', skip: [] },
        ],
        question: {
          kind: 'time',
          text: 'What time is work on Saturday?',
          target: 'new:0',
          answers: [
            answer('1–5 PM', { start: '13:00', end: '17:00' }),
            answer('2–6 PM', { start: '14:00', end: '18:00' }),
            answer('3–7 PM', { start: '15:00', end: '19:00' }),
          ],
        },
      }),
    )
    await openMyWeek(page)
    await tellWeek(page, 'work Saturday afternoon')
    check(
      'no time is made up',
      (await rowText(page, 'Work')) === 'Sat · time to pick',
      await rowText(page, 'Work'),
    )
    check('a time question needs an answer first', await looksRight(page).isDisabled())
    await page.getByRole('button', { name: '2–6 PM' }).click()
    check('the answer sets the time', (await rowText(page, 'Work')) === 'Sat · 2:00 PM–6:00 PM')
    await looksRight(page).click()
    check(
      'asks about the plan that now clashes',
      (await text(page, '.week-clash h3')) ===
        'Mount Sutro trail clashes with Work. Move to Today 8 AM?',
      await text(page, '.week-clash h3'),
    )
    await page.getByRole('button', { name: 'Keep my time' }).click()
    check('clash card gone', (await page.locator('.week-clash').count()) === 0)
    check('plan kept', (await storedPlan(page, 'sutro')).when === '2026-11-21T14:30')
    // Manual editing still works, and a clash you kept isn't asked about again.
    const titles = () => page.locator('.week-summary .commitment-row b').allInnerTexts()
    const before = await titles()
    const remove = page.getByRole('button', { name: 'Remove Study group' })
    const box = await remove.boundingBox()
    check('Remove is at least 44×44', box.width >= 44 && box.height >= 44, JSON.stringify(box))
    await remove.click()
    check(
      'Remove works',
      (await page.locator('.commitment-row', { hasText: 'Study group' }).count()) === 0,
    )
    check(
      'with an Undo toast',
      (await toastText(page)) === 'Removed Study group.' &&
        (await page.getByRole('button', { name: 'Undo' }).count()) === 1,
      await toastText(page),
    )
    await page.getByRole('button', { name: 'Undo' }).click()
    check(
      'Undo puts it back where it was',
      JSON.stringify(await titles()) === JSON.stringify(before),
    )
    check('says it was undone', (await toastText(page)) === 'Undone.')
    await remove.click()
    await page.getByRole('button', { name: 'Add a study block today' }).click()
    check(
      'Add works',
      (await page.locator('.commitment-row', { hasText: 'Study block' }).count()) === 1,
    )
    check('kept clash not asked again', (await page.locator('.week-clash').count()) === 0)
    check('no page errors', errors.length === 0, errors.join(' | '))
    await context.close()
  }

  {
    console.log('\n== My week: errors')
    const { context, page, errors } = await newPage()
    await mockWeek(page, null, 502)
    await openMyWeek(page)
    await tellWeek(page, 'gym mondays 7-8')
    check(
      'error note',
      (await text(page, '#week-text-note')) ===
        'Couldn’t read that. Try again, or change your week below.',
    )
    check(
      'stays on My week with the text kept',
      (await page.inputValue('#week-text')) === 'gym mondays 7-8',
    )
    check('week unchanged', (await storedWeek(page)).length === 11)
    await page.unroute('**/api/parse-week')
    // A reply that guesses a time is refused in the browser too.
    await mockWeek(
      page,
      update({
        commitments: [
          {
            title: 'Work',
            type: 'shift',
            days: [6],
            start: '13:00',
            end: '17:00',
            date: '',
            skip: [],
          },
        ],
      }),
    )
    await tellWeek(page, 'work Saturday afternoon')
    check(
      'guessed time refused',
      (await text(page, '#week-text-note')).startsWith('Couldn’t read that.'),
    )
    check('no draft shown', (await page.locator('.week-draft').count()) === 0)
    // parse-week errors are expected here; ignore the failed-request console line.
    const unexpected = errors.filter((error) => !error.includes('502'))
    check('no page errors', unexpected.length === 0, unexpected.join(' | '))
    await context.close()
  }
}
