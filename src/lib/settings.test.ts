// Unit tests for Settings: defaults, what each choice changes, and "Delete all my data".
// Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { checkInDue, findBannerPlan, findCatchUpCheckIn, type CheckInPlan } from './check-ins.ts'
import { buildIcs } from './ics.ts'
import { findCheckInPlan } from './outcomes.ts'
import { cleanSettings, defaultSettings } from './settings.ts'
import { deleteRealData, firstRunKey, storageKeys } from './storage.ts'

const coffee: CheckInPlan = { id: 'coffee', when: '2026-12-07T10:00', outcome: 'planned' }

describe('cleanSettings', () => {
  test('nothing stored, or nonsense: the defaults (30 min, 8 PM, reading on)', () => {
    assert.deepEqual(defaultSettings, { checkInLead: 30, eveningHour: 20, readScreenshots: true })
    for (const saved of [undefined, null, 'x', 3, [], {}])
      assert.deepEqual(cleanSettings(saved), defaultSettings)
    assert.deepEqual(
      cleanSettings({ checkInLead: 45, eveningHour: 3, readScreenshots: 'no' }),
      defaultSettings,
    )
  })

  test('keeps valid choices, including off, and repairs only what is wrong', () => {
    const off = { checkInLead: null, eveningHour: 18, readScreenshots: false } as const
    assert.deepEqual(cleanSettings(off), off)
    assert.deepEqual(cleanSettings({ ...off, eveningHour: '18' }), { ...off, eveningHour: 20 })
  })
})

describe('check-in timing', () => {
  test('the banner starts 15 or 60 minutes before, and never when off', () => {
    assert.equal(findBannerPlan([coffee], '2026-12-07T09:44', 15), undefined)
    assert.equal(findBannerPlan([coffee], '2026-12-07T09:45', 15)?.id, 'coffee')
    assert.equal(findBannerPlan([coffee], '2026-12-07T08:59', 60), undefined)
    assert.equal(findBannerPlan([coffee], '2026-12-07T09:00', 60)?.id, 'coffee')
    assert.equal(findBannerPlan([coffee], '2026-12-07T10:00', null), undefined)
  })

  test('the calendar alarm follows it; off leaves the alarm out', () => {
    const plan = {
      id: 'reel-1',
      title: 'Taco spot',
      type: '',
      area: '',
      reelUrl: 'https://www.instagram.com/reel/C8x/',
      when: '2026-12-07T10:00',
    }
    const ics = (lead?: number | null) => buildIcs(plan, 'https://x.test', new Date(0), lead)
    assert.match(ics(), /TRIGGER:-PT30M\r\n/)
    assert.match(ics(15), /TRIGGER:-PT15M\r\n/)
    assert.match(ics(60), /TRIGGER:-PT60M\r\n/)
    assert.doesNotMatch(ics(null), /VALARM|TRIGGER/)
    assert.match(ics(null), /URL:.*\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n$/)
  })
})

describe('evening check-in time', () => {
  test('real mode asks at that hour, or at the plan’s own time if later', () => {
    assert.equal(checkInDue('2026-12-07T10:00', 18), '2026-12-07T18:00')
    assert.equal(checkInDue('2026-12-07T19:30', 18), '2026-12-07T19:30')
    assert.equal(findCatchUpCheckIn([coffee], '2026-12-07T20:30', 21), undefined)
    assert.equal(findCatchUpCheckIn([coffee], '2026-12-07T21:00', 21)?.id, 'coffee')
  })

  test('the demo asks at that hour too', () => {
    const plan = { ...coffee, pushCount: 0 }
    assert.equal(findCheckInPlan([plan], '2026-12-07T17:59', 18), undefined)
    assert.equal(findCheckInPlan([plan], '2026-12-07T18:00', 18)?.id, 'coffee')
  })
})

describe('deleteRealData', () => {
  test('removes every real key and the first-run mark, and leaves the demo alone', () => {
    const data = new Map<string, string>([
      ...Object.values(storageKeys('real')).map((key) => [key, 'real'] as const),
      ...Object.values(storageKeys('demo')).map((key) => [key, 'demo'] as const),
      [firstRunKey, '1'],
    ])
    deleteRealData({
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => void data.set(key, value),
      removeItem: (key) => void data.delete(key),
    })
    assert.deepEqual([...data.keys()].sort(), Object.values(storageKeys('demo')).sort())
  })
})
