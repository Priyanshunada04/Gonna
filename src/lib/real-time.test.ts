// Unit tests for the real clock's format, real-time follow-through (Home's banner and the
// "Did you make it?" catch-up) and storage by mode. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  checkInDue,
  findBannerPlan,
  findCatchUpCheckIn,
  minutesUntil,
  type CheckInPlan,
} from './check-ins.ts'
import { formatLocal } from './clock.ts'
import {
  addMinutes,
  nextWeekTime,
  suggestThisWeekend,
  suggestTimes,
  type CommitmentLike,
} from './free-time.ts'
import { myWeekCommitments } from './my-week.ts'
import { hasRealData, migrateLegacyKeys, readMode, storageKeys } from './storage.ts'

const plan = (id: string, when: string | null, extra: Partial<CheckInPlan> = {}): CheckInPlan => ({
  id,
  when,
  outcome: 'planned',
  ...extra,
})

describe('formatLocal', () => {
  test('local time as YYYY-MM-DDTHH:MM, zero-padded', () => {
    assert.equal(formatLocal(new Date(2026, 11, 7, 9, 5)), '2026-12-07T09:05')
    assert.equal(formatLocal(new Date(2026, 0, 1, 0, 0)), '2026-01-01T00:00')
    assert.equal(formatLocal(new Date(2026, 11, 31, 23, 59, 59)), '2026-12-31T23:59')
  })
})

describe('findBannerPlan', () => {
  const coffee = plan('coffee', '2026-12-07T10:00')

  test('from 30 minutes before until 30 minutes after the start', () => {
    assert.equal(findBannerPlan([coffee], '2026-12-07T09:29'), undefined)
    assert.equal(findBannerPlan([coffee], '2026-12-07T09:30')?.id, 'coffee')
    assert.equal(findBannerPlan([coffee], '2026-12-07T10:00')?.id, 'coffee')
    assert.equal(findBannerPlan([coffee], '2026-12-07T10:29')?.id, 'coffee')
    assert.equal(findBannerPlan([coffee], '2026-12-07T10:30'), undefined)
  })

  test('only while unanswered, and not after "Not now" for that time', () => {
    assert.equal(findBannerPlan([{ ...coffee, outcome: 'went' }], '2026-12-07T09:45'), undefined)
    const dismissed = { ...coffee, bannerDismissedFor: '2026-12-07T10:00' }
    assert.equal(findBannerPlan([dismissed], '2026-12-07T09:45'), undefined)
    // Moved to another time: it shows again then.
    const moved = { ...dismissed, when: '2026-12-08T10:00' }
    assert.equal(findBannerPlan([moved], '2026-12-08T09:45')?.id, 'coffee')
  })

  test('Someday plans never show; the soonest plan wins', () => {
    const lunch = plan('lunch', '2026-12-07T10:15')
    assert.equal(findBannerPlan([plan('someday', null)], '2026-12-07T09:45'), undefined)
    assert.equal(findBannerPlan([lunch, coffee], '2026-12-07T09:50')?.id, 'coffee')
  })

  test('minutes until the start', () => {
    assert.equal(minutesUntil('2026-12-07T10:00', '2026-12-07T09:40'), 20)
    assert.equal(minutesUntil('2026-12-07T10:00', '2026-12-07T10:10'), -10)
    assert.equal(minutesUntil('2026-12-08T00:10', '2026-12-07T23:50'), 20)
  })
})

describe('findCatchUpCheckIn', () => {
  test('due at 8 PM on the plan’s day, or at its own time if later', () => {
    assert.equal(checkInDue('2026-12-07T10:00'), '2026-12-07T20:00')
    assert.equal(checkInDue('2026-12-07T21:30'), '2026-12-07T21:30')
    const morning = plan('morning', '2026-12-07T10:00')
    assert.equal(findCatchUpCheckIn([morning], '2026-12-07T19:59'), undefined)
    assert.equal(findCatchUpCheckIn([morning], '2026-12-07T20:00')?.id, 'morning')
  })

  test('a missed evening is asked at the next open, oldest first, one at a time', () => {
    const monday = plan('monday', '2026-12-07T10:00')
    const tuesday = plan('tuesday', '2026-12-08T18:00')
    const thursdayMorning = '2026-12-10T08:00'
    assert.equal(findCatchUpCheckIn([tuesday, monday], thursdayMorning)?.id, 'monday')
    const askedMonday = { ...monday, checkInAskedAt: thursdayMorning }
    assert.equal(findCatchUpCheckIn([tuesday, askedMonday], thursdayMorning)?.id, 'tuesday')
  })

  test('once per plan, and never once it has an outcome', () => {
    const asked = plan('asked', '2026-12-07T10:00', { checkInAskedAt: '2026-12-07T20:00' })
    const went = plan('went', '2026-12-07T10:00', { outcome: 'went' })
    assert.equal(findCatchUpCheckIn([asked, went], '2026-12-08T09:00'), undefined)
  })

  test('only plans from the last 7 days; older ones stay on Home without a question', () => {
    const now = '2026-12-15T09:00'
    const sixDaysAgo = plan('six', addMinutes(now, -6 * 24 * 60))
    const sevenDaysAgo = plan('seven', addMinutes(now, -7 * 24 * 60))
    const eightDaysAgo = plan('eight', addMinutes(now, -8 * 24 * 60))
    assert.equal(findCatchUpCheckIn([eightDaysAgo], now), undefined)
    assert.equal(findCatchUpCheckIn([sevenDaysAgo], now)?.id, 'seven')
    assert.equal(findCatchUpCheckIn([eightDaysAgo, sixDaysAgo], now)?.id, 'six')
  })

  test('Someday plans are never asked about', () => {
    assert.equal(findCatchUpCheckIn([plan('someday', null)], '2026-12-07T21:00'), undefined)
  })
})

describe('never a time in the past', () => {
  // A spread of real moments: early, late, Sunday night, month and year ends.
  const moments = [
    '2026-12-07T00:05',
    '2026-12-07T07:59',
    '2026-12-07T13:37',
    '2026-12-07T21:55',
    '2026-12-07T23:30',
    '2026-12-13T22:45', // Sunday night
    '2026-11-30T23:50', // month end
    '2026-12-31T23:59', // year end
  ]
  const weeks: [string, CommitmentLike[]][] = [
    ['an empty week', []],
    ['the sample week', myWeekCommitments],
  ]
  for (const [label, commitments] of weeks)
    test(`every suggestion is after now (${label})`, () => {
      for (const now of moments) {
        for (const type of ['', 'Bakery', 'Event', 'Trip', 'Outdoors']) {
          for (const { when } of suggestTimes({ now, commitments, plans: [], type }))
            assert.ok(when > now, `${type || 'any'} at ${now}: ${when}`)
          const weekend = suggestThisWeekend({ now, commitments, plans: [], type })
          if (weekend) assert.ok(weekend.when > now, `weekend at ${now}: ${weekend.when}`)
          const next = nextWeekTime({ now, commitments, plans: [], when: null, type })
          if (next) assert.ok(next.when > now, `next week at ${now}: ${next.when}`)
        }
      }
    })
})

describe('storage by mode', () => {
  const fakeStorage = (entries: Record<string, string> = {}) => {
    const map = new Map(Object.entries(entries))
    return {
      map,
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
      removeItem: (key: string) => void map.delete(key),
    }
  }

  test('separate keys for real and demo', () => {
    assert.deepEqual(storageKeys('real'), {
      plans: 'gonna.real.plans',
      commitments: 'gonna.real.commitments',
      now: 'gonna.real.now',
      settings: 'gonna.real.settings',
      homeScreenTip: 'gonna.real.homeScreenTip',
    })
    assert.equal(storageKeys('demo').plans, 'gonna.demo.plans')
  })

  test('data under the old keys becomes demo data, once', () => {
    const storage = fakeStorage({
      'gonna.plans': '[1]',
      'gonna.commitments': '[2]',
      'gonna.now': '"2026-11-15T07:00"',
    })
    assert.equal(migrateLegacyKeys(storage), true)
    assert.deepEqual(Object.fromEntries(storage.map), {
      'gonna.demo.plans': '[1]',
      'gonna.demo.commitments': '[2]',
      'gonna.demo.now': '"2026-11-15T07:00"',
    })
    assert.equal(migrateLegacyKeys(storage), false)
  })

  test('existing demo data wins over old keys; real data is never touched', () => {
    const storage = fakeStorage({
      'gonna.plans': '[old]',
      'gonna.demo.plans': '[demo]',
      'gonna.real.plans': '[real]',
    })
    migrateLegacyKeys(storage)
    assert.deepEqual(Object.fromEntries(storage.map), {
      'gonna.demo.plans': '[demo]',
      'gonna.real.plans': '[real]',
    })
  })

  test('mode: ?demo=1, then what was stored, then real', () => {
    assert.equal(readMode(fakeStorage(), ''), 'real')
    assert.equal(readMode(fakeStorage(), '?demo=1'), 'demo')
    assert.equal(readMode(fakeStorage({ 'gonna.mode': 'demo' }), ''), 'demo')
    assert.equal(readMode(fakeStorage({ 'gonna.mode': 'nonsense' }), '?u=x'), 'real')
  })

  test('real data exists once a plan or a commitment is saved', () => {
    assert.equal(hasRealData(fakeStorage()), false)
    assert.equal(hasRealData(fakeStorage({ 'gonna.real.plans': '[]' })), false)
    assert.equal(hasRealData(fakeStorage({ 'gonna.real.commitments': '[{}]' })), true)
    assert.equal(hasRealData(fakeStorage({ 'gonna.real.plans': 'not json' })), false)
  })
})
