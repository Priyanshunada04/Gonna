// Unit tests for "Add to calendar" (.ics). Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { applyPlanChanges } from './calendar.ts'
import { oldPlaceholderTitle as placeholderTitle } from './plan-name.ts'
import {
  buildIcs,
  calendarTitle,
  calendarUid,
  escapeText,
  foldLine,
  icsFileName,
  planLink,
  utcStamp,
  type CalendarPlan,
} from './ics.ts'

// Plan times are on the device's clock; these tests use San Francisco's.
process.env.TZ = 'America/Los_Angeles'

const origin = 'https://gonnaai.vercel.app'
const stamp = new Date(Date.UTC(2026, 11, 7, 17, 5))
const taco: CalendarPlan = {
  id: 'reel-mf3k2-ab12',
  title: 'Taco spot',
  type: 'Restaurant',
  area: 'Mission',
  reelUrl: 'https://www.instagram.com/reel/C8xAbc123/?igsh=xyz',
  when: '2026-12-12T18:00',
}
// The unfolded lines of an .ics file, without the line breaks.
const lines = (ics: string) => ics.replace(/\r\n /g, '').split('\r\n')
const field = (ics: string, name: string) =>
  lines(ics)
    .find((line) => line.startsWith(`${name}:`))
    ?.slice(name.length + 1)

describe('utcStamp', () => {
  test('local time to UTC, across both 2027 daylight-saving changes', () => {
    assert.equal(utcStamp('2026-12-12T18:00'), '20261213T020000Z') // PST, next UTC day
    assert.equal(utcStamp('2027-03-13T10:00'), '20270313T180000Z') // PST
    assert.equal(utcStamp('2027-03-14T10:00'), '20270314T170000Z') // PDT from Mar 14
    assert.equal(utcStamp('2027-11-06T10:00'), '20271106T170000Z') // PDT
    assert.equal(utcStamp('2027-11-07T10:00'), '20271107T180000Z') // PST from Nov 7
  })
})

describe('buildIcs', () => {
  test('one event, start and end in UTC: 90 minutes for a plan', () => {
    const ics = buildIcs(taco, origin, stamp)
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'))
    assert.ok(ics.endsWith('END:VEVENT\r\nEND:VCALENDAR\r\n'))
    assert.equal(lines(ics).filter((line) => line === 'BEGIN:VEVENT').length, 1)
    assert.equal(field(ics, 'DTSTART'), '20261213T020000Z')
    assert.equal(field(ics, 'DTEND'), '20261213T033000Z')
    assert.equal(field(ics, 'DTSTAMP'), '20261207T170500Z')
    assert.equal(field(ics, 'SUMMARY'), 'Taco spot')
  })

  test('4 hours for a trip', () => {
    const ics = buildIcs({ ...taco, type: 'Trip', when: '2027-01-09T09:00' }, origin, stamp)
    assert.equal(field(ics, 'DTSTART'), '20270109T170000Z')
    assert.equal(field(ics, 'DTEND'), '20270109T210000Z')
  })

  test('an alarm 30 minutes before', () => {
    const ics = lines(buildIcs(taco, origin, stamp))
    const alarm = ics.slice(ics.indexOf('BEGIN:VALARM'), ics.indexOf('END:VALARM') + 1)
    assert.deepEqual(alarm, [
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:Taco spot',
      'TRIGGER:-PT30M',
      'END:VALARM',
    ])
  })

  test('the reel link and a link back to the plan in the notes', () => {
    const ics = buildIcs(taco, origin, stamp)
    assert.equal(
      field(ics, 'DESCRIPTION'),
      'Reel: https://www.instagram.com/reel/C8xAbc123/?igsh=xyz\\n' +
        'Plan in Gonna: https://gonnaai.vercel.app/plan/reel-mf3k2-ab12',
    )
    assert.equal(field(ics, 'URL'), 'https://gonnaai.vercel.app/plan/reel-mf3k2-ab12')
    // The link uses the address the plan was saved on.
    const preview = buildIcs(taco, 'https://gonnaai-git-x.vercel.app/', stamp)
    assert.equal(field(preview, 'URL'), 'https://gonnaai-git-x.vercel.app/plan/reel-mf3k2-ab12')
  })

  test('the area as the location, and no location line when it is unknown', () => {
    assert.equal(field(buildIcs(taco, origin, stamp), 'LOCATION'), 'Mission')
    const noArea = buildIcs({ ...taco, area: ' ' }, origin, stamp)
    assert.equal(field(noArea, 'LOCATION'), undefined)
  })

  test('a stable UID for the plan, and SEQUENCE from the number of moves', () => {
    const first = buildIcs(taco, origin, stamp)
    const moved = buildIcs(
      { ...taco, when: '2026-12-19T18:00', calendarSequence: 2 },
      origin,
      stamp,
    )
    assert.equal(field(first, 'UID'), calendarUid(taco.id))
    assert.equal(field(moved, 'UID'), field(first, 'UID'))
    assert.equal(field(first, 'SEQUENCE'), '0')
    assert.equal(field(moved, 'SEQUENCE'), '2')
  })

  test('every line ends in CRLF and fits in 75 bytes', () => {
    const long = { ...taco, title: `Café ${'très '.repeat(30)}long`, area: 'Inner Sunset' }
    const ics = buildIcs(long, origin, stamp)
    assert.ok(!/[^\r]\n/.test(ics))
    for (const line of ics.split('\r\n'))
      assert.ok(new TextEncoder().encode(line).length <= 75, line)
    assert.equal(field(ics, 'SUMMARY'), long.title)
  })
})

describe('the event name (what the alarm shows)', () => {
  const saved = { ...taco, title: placeholderTitle, type: '', area: '', outcome: 'planned' }

  test('the place or activity the read found, not "Saved reel"', () => {
    const read = { ...saved, title: 'Butter & Crumble', type: 'bakery', area: 'Mission' }
    const ics = buildIcs(read, origin, stamp)
    assert.equal(field(ics, 'SUMMARY'), 'Butter & Crumble')
    const alarm = lines(ics).slice(lines(ics).indexOf('BEGIN:VALARM'))
    assert.ok(alarm.includes('DESCRIPTION:Butter & Crumble'))
    assert.equal(calendarTitle({ ...saved, title: 'Sunset hike' }), 'Sunset hike')
  })

  test('what the read did find when it found no name, else the link, never "Saved reel"', () => {
    assert.equal(calendarTitle({ ...saved, type: 'bakery', area: 'Mission' }), 'Bakery · Mission')
    assert.equal(calendarTitle({ ...saved, area: 'Inner Sunset' }), 'Inner Sunset')
    assert.equal(calendarTitle(saved), 'Instagram reel')
    assert.equal(calendarTitle({ ...saved, title: '  ' }), 'Instagram reel')
    assert.equal(
      calendarTitle({ ...saved, reelUrl: 'https://www.linkedin.com/posts/x' }),
      'Link from linkedin.com',
    )
    assert.equal(calendarTitle({ ...saved, reelUrl: '' }), 'Gonna plan')
    assert.equal(field(buildIcs(saved, origin, stamp), 'SUMMARY'), 'Instagram reel')
    assert.ok(!buildIcs(saved, origin, stamp).includes(placeholderTitle))
  })

  test('a moved plan that got a name since: same UID, higher SEQUENCE, the new name', () => {
    const first = buildIcs(saved, origin, stamp)
    const named = applyPlanChanges(saved, { title: 'Butter & Crumble', area: 'Mission' })
    const moved = applyPlanChanges(named, { when: '2026-12-19T18:00' })
    const again = buildIcs(moved, origin, stamp)
    assert.equal(field(first, 'SUMMARY'), 'Instagram reel')
    assert.equal(field(again, 'UID'), field(first, 'UID'))
    assert.equal(field(first, 'SEQUENCE'), '0')
    assert.equal(field(buildIcs(named, origin, stamp), 'SEQUENCE'), '1')
    assert.equal(field(again, 'SEQUENCE'), '2')
    assert.equal(field(again, 'SUMMARY'), 'Butter & Crumble')
    assert.equal(field(again, 'DTSTART'), '20261220T020000Z')
  })
})

describe('text and names', () => {
  test('escapes commas, semicolons, backslashes and line breaks', () => {
    assert.equal(escapeText('Tacos, beer; a\\b\nnext'), 'Tacos\\, beer\\; a\\\\b\\nnext')
  })

  test('folds after 75 bytes without splitting a character', () => {
    assert.equal(foldLine('short'), 'short')
    const folded = foldLine(`SUMMARY:${'é'.repeat(60)}`)
    for (const part of folded.split('\r\n')) assert.ok(new TextEncoder().encode(part).length <= 75)
    assert.equal(folded.replace(/\r\n /g, ''), `SUMMARY:${'é'.repeat(60)}`)
  })

  test('plan link and file name', () => {
    assert.equal(planLink(origin, 'a b'), 'https://gonnaai.vercel.app/plan/a%20b')
    assert.equal(icsFileName('Taco spot in the Mission!'), 'gonna-taco-spot-in-the-mission.ics')
    assert.equal(icsFileName('☕'), 'gonna-plan.ics')
    assert.equal(icsFileName('Gonna plan'), 'gonna-plan.ics')
  })
})
