// Unit tests for the free-time engine. Run with `pnpm test` (node --test; Node runs the
// TypeScript directly).
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  addMinutes,
  appliesOn,
  findFreeWindows,
  findNewClashes,
  findTimeClash,
  formatPlanDate,
  formatPlanDateTime,
  formatShortTime,
  nextWeekTime,
  parseOpenHours,
  planMinutes,
  suggestionLabel,
  suggestThisWeekend,
  suggestTimes,
  thisWeekendDates,
  type CommitmentLike,
  type PlanLike,
} from './free-time.ts'
import { myWeekCommitments } from './my-week.ts'

// A sample week with plans on it (the demo's first seed week; the demo now uses my-week.ts,
// tested below). 2026-11-15 is a Sunday.
const week: CommitmentLike[] = [
  { days: [1, 3], start: '10:00', end: '11:30' }, // ML class Mon, Wed
  { days: [2, 4], start: '14:00', end: '18:00' }, // Library shift Tue, Thu
  { days: [1, 3, 5], start: '08:00', end: '09:00' }, // Gym Mon, Wed, Fri
  { days: [6], start: '13:00', end: '18:00' }, // Work Sat
]
const seedPlans: PlanLike[] = [
  { when: '2026-11-19T18:00', outcome: 'planned', type: 'Event' }, // SFMOMA, Thu
  { when: '2026-11-21T09:00', outcome: 'planned', type: 'Outdoors' }, // Mount Sutro, Sat
]
const sundayMorning = '2026-11-15T09:30'

const windowsOn = (date: string, options: Parameters<typeof findFreeWindows>[0]) =>
  findFreeWindows(options)
    .filter((window) => window.start.startsWith(date))
    .map((window) => `${window.start.slice(11)}–${window.end.slice(11)}`)

describe('findFreeWindows', () => {
  test('fills the gaps between commitments, 8 AM–10 PM', () => {
    // Monday: gym 8–9, ML 10–11:30. 9–10 is only 60 minutes, so it's not a window.
    assert.deepEqual(
      windowsOn('2026-11-16', { now: '2026-11-16T07:00', commitments: week, plans: [], days: 1 }),
      ['11:30–22:00'],
    )
    // Tuesday: library 2–6 PM.
    assert.deepEqual(
      windowsOn('2026-11-17', { now: '2026-11-17T07:00', commitments: week, plans: [], days: 1 }),
      ['08:00–14:00', '18:00–22:00'],
    )
  })

  test('a window may start exactly when a commitment ends, and end exactly when one starts', () => {
    const commitments = [
      { days: [1], start: '08:00', end: '12:00' },
      { days: [1], start: '13:30', end: '22:00' },
    ]
    assert.deepEqual(
      windowsOn('2026-11-16', { now: '2026-11-16T07:00', commitments, plans: [], days: 1 }),
      ['12:00–13:30'],
    )
  })

  test('90 minutes is enough; 89 is not', () => {
    const exactly = [
      { days: [1], start: '08:00', end: '12:00' },
      { days: [1], start: '13:30', end: '22:00' },
    ]
    const short = [
      { days: [1], start: '08:00', end: '12:00' },
      { days: [1], start: '13:29', end: '22:00' },
    ]
    const options = { now: '2026-11-16T07:00', plans: [], days: 1 }
    assert.equal(findFreeWindows({ ...options, commitments: exactly }).length, 1)
    assert.equal(findFreeWindows({ ...options, commitments: short }).length, 0)
  })

  test('overlapping and out-of-hours commitments merge correctly', () => {
    const commitments = [
      { days: [1], start: '07:00', end: '09:00' }, // starts before the day
      { days: [1], start: '10:00', end: '12:00' },
      { days: [1], start: '11:00', end: '13:00' }, // overlaps the previous one
      { days: [1], start: '21:00', end: '23:30' }, // runs past 10 PM
    ]
    assert.deepEqual(
      windowsOn('2026-11-16', { now: '2026-11-16T07:00', commitments, plans: [], days: 1 }),
      ['13:00–21:00'],
    )
  })

  test('a fully booked day has no windows', () => {
    const commitments = [{ days: [3], start: '08:00', end: '22:00' }]
    const windows = findFreeWindows({ now: '2026-11-15T07:00', commitments, plans: [], days: 7 })
    assert.equal(windows.filter((window) => window.start.startsWith('2026-11-18')).length, 0)
    assert.equal(windows.length, 6) // every other day still has one
  })

  test('other plans block 90 minutes, trips 4 hours; resolved and someday plans block nothing', () => {
    const now = '2026-11-15T07:00' // Sunday, no commitments
    const at = (type: string, outcome = 'planned', when: string | null = '2026-11-15T12:00') => [
      { when, outcome, type },
    ]
    const windows = (plans: PlanLike[]) =>
      windowsOn('2026-11-15', { now, commitments: [], plans, days: 1 })
    assert.deepEqual(windows(at('Bakery')), ['08:00–12:00', '13:30–22:00'])
    assert.deepEqual(windows(at('Trip')), ['08:00–12:00', '16:00–22:00'])
    assert.deepEqual(windows(at('Bakery', 'went')), ['08:00–22:00'])
    assert.deepEqual(windows(at('Bakery', 'planned', null)), ['08:00–22:00'])
  })

  test('nothing starts in the past', () => {
    assert.deepEqual(
      windowsOn('2026-11-15', { now: '2026-11-15T15:10', commitments: [], plans: [], days: 1 }),
      ['15:10–22:00'],
    )
    // 9 PM leaves only an hour today.
    assert.deepEqual(
      windowsOn('2026-11-15', { now: '2026-11-15T21:00', commitments: [], plans: [], days: 1 }),
      [],
    )
  })

  test('covers exactly the next 14 days', () => {
    const windows = findFreeWindows({ now: '2026-11-15T07:00', commitments: [], plans: [] })
    const dates = [...new Set(windows.map((window) => window.start.slice(0, 10)))]
    assert.equal(dates.length, 14)
    assert.equal(dates[0], '2026-11-15')
    assert.equal(dates.at(-1), '2026-11-28')
  })

  test('daylight saving days are ordinary days', () => {
    // US clocks change on 2026-03-08 and 2026-11-01.
    for (const date of ['2026-03-08', '2026-11-01']) {
      assert.deepEqual(
        windowsOn(date, { now: `${date}T07:00`, commitments: [], plans: [], days: 1 }),
        ['08:00–22:00'],
      )
    }
    assert.equal(addMinutes('2026-03-07T12:00', 24 * 60), '2026-03-08T12:00')
  })
})

describe('a student week (my-week.ts, the demo seed)', () => {
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const short = (time: string) => formatShortTime(time).replace(/ (AM|PM)$/, '')
  // "Mon 1–4 PM", "Sun 8 AM–1 PM": the meridiem once when both ends share it.
  const describeWindow = ({ start, end }: { start: string; end: string }) => {
    const [from, to] = [formatShortTime(start.slice(11)), formatShortTime(end.slice(11))]
    const sameHalf = from.slice(-2) === to.slice(-2)
    const day = weekdays[new Date(`${start.slice(0, 10)}T12:00Z`).getUTCDay()]
    return `${day} ${sameHalf ? short(start.slice(11)) : from}–${to}`
  }

  test('free windows over a whole week, Mon–Sun', () => {
    const windows = findFreeWindows({
      now: '2026-11-16T00:00', // Monday, before the day starts
      commitments: myWeekCommitments,
      plans: [],
      days: 7,
    })
    assert.deepEqual(windows.map(describeWindow), [
      'Mon 8–10 AM',
      'Mon 11:30 AM–2 PM',
      'Mon 6–10 PM',
      'Tue 10:30 AM–12:30 PM',
      'Tue 2–6 PM',
      'Tue 8–10 PM',
      'Wed 8–10 AM',
      'Wed 11:30 AM–1 PM', // exactly 90 minutes still counts
      'Wed 8–10 PM',
      'Thu 10:30 AM–12:30 PM',
      'Thu 2–10 PM',
      'Fri 8–10 AM',
      'Fri 2–10 PM',
      'Sat 8–11 AM',
      'Sat 2–10 PM',
      'Sun 8 AM–1 PM',
      'Sun 4–10 PM',
    ])
  })

  test('early gym and short gaps are not windows', () => {
    // Gym 7–8 is before the day starts; Tue/Thu 8–9 AM and Wed 3–4 PM are under 90 minutes.
    const windows = findFreeWindows({
      now: '2026-11-16T00:00',
      commitments: myWeekCommitments,
      plans: [],
      days: 7,
    })
    assert.ok(windows.every((window) => window.start.slice(11) >= '08:00'))
    for (const gap of ['2026-11-17T08:00', '2026-11-18T15:00', '2026-11-19T08:00'])
      assert.ok(!windows.some((window) => window.start === gap), gap)
  })

  test('at the demo clock (Sun 7 AM) a bakery gets Sunday 8 AM, free until 1 PM', () => {
    // 7 AM is the latest clock that still leaves the hour's notice before 8 AM, which is
    // why the demo starts there.
    const [top] = suggestTimes({
      now: '2026-11-15T07:00',
      commitments: myWeekCommitments,
      plans: [],
      type: 'Bakery',
    })
    assert.equal(top.when, '2026-11-15T08:00')
    assert.equal(top.freeUntil, '13:00')
    assert.equal(`${top.label} · ${top.reason}`, 'Today 8 AM · free until 1 PM')
  })

  test('later on Sunday morning (9:30 AM) a bakery gets 10:30, still before Sunday study', () => {
    const [top] = suggestTimes({
      now: sundayMorning,
      commitments: myWeekCommitments,
      plans: [],
      type: 'Bakery',
    })
    assert.equal(`${top.label} · ${top.reason}`, 'Today 10:30 AM · free until 1 PM')
  })
})

describe('suggestTimes', () => {
  const seed = { now: sundayMorning, commitments: week, plans: seedPlans }

  test('three best times from the seed week, one per day, at least an hour out', () => {
    const suggestions = suggestTimes(seed)
    assert.deepEqual(
      suggestions.map(({ label, reason }) => `${label} · ${reason}`),
      [
        'Today 10:30 AM · free until 10 PM',
        'Tomorrow 11:30 AM · free until 10 PM',
        'Tue 8 AM · free until 2 PM',
      ],
    )
    assert.deepEqual(
      suggestions.map(({ when, freeUntil }) => `${when} ${freeUntil}`),
      ['2026-11-15T10:30 22:00', '2026-11-16T11:30 22:00', '2026-11-17T08:00 14:00'],
    )
  })

  test('never overlaps a commitment or another plan', () => {
    for (const now of [
      '2026-11-15T09:30',
      '2026-11-16T12:10',
      '2026-11-19T17:45',
      '2026-11-21T06:00',
    ]) {
      for (const type of [undefined, 'Bakery', 'Restaurant', 'Event', 'Trip', 'Museum']) {
        for (const suggestion of suggestTimes({
          now,
          commitments: week,
          plans: seedPlans,
          type,
          count: 14,
        })) {
          assert.equal(
            findTimeClash({ when: suggestion.when, type, commitments: week, plans: seedPlans }),
            null,
            `${type ?? 'any'} at ${suggestion.when} (now ${now})`,
          )
          assert.ok(suggestion.when >= addMinutes(now, 60), `${suggestion.when} is an hour out`)
        }
      }
    }
  })

  test('bakeries get mornings', () => {
    // Monday and Wednesday are only free after 11:30, too late for a 90-minute morning visit.
    assert.deepEqual(
      suggestTimes({ ...seed, type: 'Bakery' }).map((suggestion) => suggestion.label),
      ['Today 10:30 AM', 'Tue 8 AM', 'Thu 8 AM'],
    )
  })

  test('opening hours: start after opening, finish before closing', () => {
    // Closes at 11: a visit has to start by 9:30, so Sunday 10:30 is out.
    const closesEarly = suggestTimes({
      ...seed,
      type: 'Bakery',
      hours: parseOpenHours('8 AM–11 AM'),
    })
    assert.equal(closesEarly[0].label, 'Tue 8 AM')
    // Opens at 9: Tuesday's free time starts at 8, the visit at 9.
    const opensLate = suggestTimes({ ...seed, hours: parseOpenHours('9 AM–5 PM') })
    assert.deepEqual(
      opensLate.map((suggestion) => suggestion.label),
      ['Today 10:30 AM', 'Tomorrow 11:30 AM', 'Tue 9 AM'],
    )
  })

  test('evening events and lunch-or-dinner restaurants', () => {
    assert.ok(suggestTimes({ ...seed, type: 'Event' }).every((s) => s.when.slice(11) >= '17:00'))
    for (const suggestion of suggestTimes({ ...seed, type: 'Restaurant', count: 10 })) {
      const time = suggestion.when.slice(11)
      assert.ok((time >= '11:30' && time <= '12:30') || (time >= '17:30' && time <= '19:30'), time)
    }
  })

  test('trips need 4 free hours and prefer weekends', () => {
    const trips = suggestTimes({ ...seed, type: 'Trip' })
    // Saturday 10:30–1 is only 2.5 hours; 6–10 PM fits.
    assert.deepEqual(
      trips.slice(0, 2).map((s) => s.when),
      ['2026-11-15T10:30', '2026-11-21T18:00'],
    )
    assert.equal(planMinutes('trip'), 240)
    assert.equal(planMinutes('Bakery'), 90)
  })

  test('nothing free means no suggestions', () => {
    const booked = [{ days: [0, 1, 2, 3, 4, 5, 6], start: '08:00', end: '22:00' }]
    assert.deepEqual(suggestTimes({ now: sundayMorning, commitments: booked, plans: [] }), [])
  })

  test('this weekend', () => {
    assert.deepEqual(thisWeekendDates('2026-11-15T09:30'), ['2026-11-15', '2026-11-15']) // Sun
    assert.deepEqual(thisWeekendDates('2026-11-18T09:30'), ['2026-11-21', '2026-11-22']) // Wed
    assert.deepEqual(thisWeekendDates('2026-11-21T09:30'), ['2026-11-21', '2026-11-22']) // Sat
    const fromWednesday = suggestThisWeekend({ ...seed, now: '2026-11-18T09:30' })
    // Saturday 9–10:30 is Mount Sutro; 10:30–1 fits a 90-minute plan.
    assert.equal(fromWednesday?.when, '2026-11-21T10:30')
  })
})

describe('nextWeekTime', () => {
  test('first fitting window at least 7 days later', () => {
    const next = nextWeekTime({
      now: '2026-11-17T07:40',
      commitments: week,
      plans: seedPlans,
      when: '2026-11-17T08:00',
      type: 'Bakery',
      hours: parseOpenHours('8 AM–5 PM'),
    })
    assert.equal(next?.when, '2026-11-24T08:00')
  })

  test('a past plan moves to a week after now, not after its old date', () => {
    const next = nextWeekTime({
      now: '2026-12-10T09:00',
      commitments: week,
      plans: [],
      when: '2026-11-19T18:00',
      type: 'Event',
    })
    // Thursday Dec 17: library until 6 PM, then the evening is free.
    assert.equal(next?.when, '2026-12-17T18:00')
  })

  test('skips a slot that is now busy', () => {
    const next = nextWeekTime({
      now: '2026-11-15T09:30',
      commitments: week,
      plans: [{ when: '2026-11-22T10:00', outcome: 'planned' }],
      when: '2026-11-15T10:00',
    })
    assert.equal(next?.when, '2026-11-22T11:30')
  })

  test('someday plans get a time a week from now', () => {
    const next = nextWeekTime({ now: sundayMorning, commitments: week, plans: [], when: null })
    assert.equal(next?.when, '2026-11-22T09:30')
  })
})

describe('findTimeClash', () => {
  const base = { commitments: week, plans: [] }
  test('closing and opening times', () => {
    const hours = parseOpenHours('8 AM–12 PM')
    assert.deepEqual(findTimeClash({ ...base, when: '2026-11-16T11:30', type: 'Bakery', hours }), {
      kind: 'closes',
      at: 720,
    })
    assert.deepEqual(
      findTimeClash({ ...base, when: '2026-11-15T07:30', hours: parseOpenHours('8 AM–5 PM') }),
      { kind: 'opens', at: 480 },
    )
  })
  test("the type's usual time", () => {
    assert.deepEqual(findTimeClash({ ...base, when: '2026-11-15T18:00', type: 'Bakery' }), {
      kind: 'type',
      phrase: 'in the morning',
    })
  })
  test('a trip that runs into a commitment', () => {
    // Saturday 10:30 + 4 hours runs into work at 1 PM.
    assert.deepEqual(findTimeClash({ ...base, when: '2026-11-21T10:30', type: 'Trip' }), {
      kind: 'busy',
    })
  })
  test('no clash when it fits, or when there is no time', () => {
    assert.equal(
      findTimeClash({
        ...base,
        when: '2026-11-17T08:00',
        type: 'Bakery',
        hours: parseOpenHours('8–5'),
      }),
      null,
    )
    assert.equal(findTimeClash({ ...base, when: null, type: 'Bakery' }), null)
  })
})

describe('parseOpenHours', () => {
  const cases: [string, string | null][] = [
    ['8 AM–5 PM', '08:00–17:00'],
    ['8am-5pm', '08:00–17:00'],
    ['Open 8–5 every day', '08:00–17:00'],
    ['8:30 AM – 5:30 PM', '08:30–17:30'],
    ['11 AM to 10 PM', '11:00–22:00'],
    ['11–2 PM', '11:00–14:00'],
    ['5–9 PM', '17:00–21:00'],
    ['12–3', '12:00–15:00'],
    ['11 AM–12 AM', '11:00–24:00'],
    ['08:00-17:00', '08:00–17:00'],
    ['Daily', null],
    ['', null],
  ]
  for (const [text, expected] of cases) {
    test(JSON.stringify(text), () => {
      const hours = parseOpenHours(text)
      const pad = (minutes: number) =>
        `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`
      assert.equal(hours && `${pad(hours.open)}–${pad(hours.close)}`, expected)
    })
  }
})

describe('formatting', () => {
  test('times always have AM/PM', () => {
    assert.equal(formatShortTime(22 * 60), '10 PM')
    assert.equal(formatShortTime('11:30'), '11:30 AM')
    assert.equal(formatShortTime(12 * 60), '12 PM')
    assert.equal(formatShortTime(24 * 60), '12 AM')
  })
  test('labels relative to now', () => {
    assert.equal(suggestionLabel('2026-11-15T16:00', sundayMorning), 'Today 4 PM')
    assert.equal(suggestionLabel('2026-11-16T09:00', sundayMorning), 'Tomorrow 9 AM')
    assert.equal(suggestionLabel('2026-11-21T09:30', sundayMorning), 'Sat 9:30 AM')
    assert.equal(suggestionLabel('2026-11-23T09:00', sundayMorning), 'Nov 23, 9 AM')
  })
  test('plan date and time', () => {
    assert.equal(formatPlanDateTime('2026-11-21T16:00'), 'Sat, Nov 21, 4 PM')
    assert.equal(formatPlanDateTime('2026-11-17T11:30'), 'Tue, Nov 17, 11:30 AM')
  })
})

describe('one-off and skipped dates', () => {
  const gym = { days: [1, 3], start: '08:00', end: '09:00', skip: ['2026-11-18'] }
  const midterm = { days: [4], start: '14:00', end: '16:00', date: '2026-11-19' }

  test('appliesOn', () => {
    assert.equal(appliesOn(gym, '2026-11-16'), true) // Mon
    assert.equal(appliesOn(gym, '2026-11-18'), false) // Wed, skipped
    assert.equal(appliesOn(gym, '2026-11-25'), true) // the Wed after
    assert.equal(appliesOn(midterm, '2026-11-19'), true)
    assert.equal(appliesOn(midterm, '2026-11-26'), false) // a one-off doesn't repeat
  })

  test('free windows honour them', () => {
    const options = { now: '2026-11-16T00:00', commitments: [gym, midterm], plans: [], days: 14 }
    assert.deepEqual(windowsOn('2026-11-18', options), ['08:00–22:00'])
    assert.deepEqual(windowsOn('2026-11-25', options), ['09:00–22:00'])
    assert.deepEqual(windowsOn('2026-11-19', options), ['08:00–14:00', '16:00–22:00'])
    assert.deepEqual(windowsOn('2026-11-26', options), ['08:00–22:00'])
  })

  test('formatPlanDate', () => {
    assert.equal(formatPlanDate('2026-11-19'), 'Thu, Nov 19')
  })
})

describe('findNewClashes', () => {
  const now = '2026-11-15T07:00'
  const thursdayEvening = {
    id: 'sfmoma',
    when: '2026-11-19T18:00',
    outcome: 'planned',
    type: 'Event',
  }
  const saturdayHike = {
    id: 'sutro',
    when: '2026-11-21T14:30',
    outcome: 'planned',
    type: 'Outdoors',
  }
  const plans = [saturdayHike, thursdayEvening]
  const libraryShift = { title: 'Library shift', days: [4], start: '13:00', end: '17:00' }
  const midterm = { title: 'Midterm', days: [4], start: '17:00', end: '19:00', date: '2026-11-19' }

  test('a plan the new week runs into, with the commitment it hits', () => {
    const clashes = findNewClashes({
      now,
      before: [libraryShift],
      after: [libraryShift, midterm],
      plans,
    })
    assert.deepEqual(
      clashes.map(({ plan, commitment }) => [plan.id, commitment.title]),
      [['sfmoma', 'Midterm']],
    )
  })

  test('touching end to start is not a clash; 90 minutes (4 hours for trips) is', () => {
    const before: (typeof libraryShift)[] = []
    const endsAtSix = { title: 'Class', days: [4], start: '16:00', end: '18:00' }
    assert.equal(findNewClashes({ now, before, after: [endsAtSix], plans }).length, 0)
    const startsAt730 = { title: 'Class', days: [4], start: '19:15', end: '20:00' }
    assert.equal(findNewClashes({ now, before, after: [startsAt730], plans }).length, 1)
    const trip = { id: 'trip', when: '2026-11-21T09:00', outcome: 'planned', type: 'Trip' }
    const afternoon = { title: 'Work', days: [6], start: '12:30', end: '17:00' }
    assert.equal(findNewClashes({ now, before, after: [afternoon], plans: [trip] }).length, 1)
  })

  test('a clash that was already there is not asked about again', () => {
    const work = { title: 'Work', days: [6], start: '14:00', end: '18:00' }
    // Kept once: the same clash in the next week change isn't reported.
    assert.equal(findNewClashes({ now, before: [work], after: [work], plans }).length, 0)
    // Even when the week was rewritten with new ids.
    const rewritten = [{ ...work, id: 'other-id' }]
    assert.equal(findNewClashes({ now, before: [work], after: rewritten, plans }).length, 0)
  })

  test('skips past, resolved and Someday plans; a skipped date frees the plan', () => {
    const after = [libraryShift, midterm]
    const past = { ...thursdayEvening, id: 'past' }
    assert.equal(
      findNewClashes({ now: '2026-11-20T09:00', before: [], after, plans: [past] }).length,
      0,
    )
    const went = { ...thursdayEvening, outcome: 'went' }
    const someday = { ...thursdayEvening, when: null }
    assert.equal(findNewClashes({ now, before: [], after, plans: [went, someday] }).length, 0)
    const lectureSkipped = {
      title: 'Lecture',
      days: [4],
      start: '17:30',
      end: '19:00',
      skip: ['2026-11-19'],
    }
    assert.equal(findNewClashes({ now, before: [], after: [lectureSkipped], plans }).length, 0)
  })

  test('soonest first', () => {
    const everyEvening = { title: 'Shift', days: [4, 6], start: '14:00', end: '22:00' }
    const clashes = findNewClashes({ now, before: [], after: [everyEvening], plans })
    assert.deepEqual(
      clashes.map(({ plan }) => plan.id),
      ['sfmoma', 'sutro'],
    )
  })
})
