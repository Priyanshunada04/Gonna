// Unit tests for "Add to calendar" state: moves, out-of-date events and Home's offer.
// Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  applyPlanChanges,
  calendarChange,
  calendarOutOfDate,
  findCalendarUpdate,
  type CalendarState,
} from './calendar.ts'

type TestPlan = CalendarState & { id: string; title: string }
const plan = (id: string, when: string | null, extra: Partial<TestPlan> = {}): TestPlan => ({
  id,
  title: id,
  when,
  outcome: 'planned',
  ...extra,
})
const now = '2026-12-07T09:00'

describe('applyPlanChanges', () => {
  test('a new time is a move: SEQUENCE goes up by one each time', () => {
    const first = applyPlanChanges(plan('a', '2026-12-08T10:00'), { when: '2026-12-15T10:00' })
    assert.equal(first.calendarSequence, 1)
    const second = applyPlanChanges(first, { when: '2026-12-22T10:00' })
    assert.equal(second.calendarSequence, 2)
  })

  test('the same time again, or the same name, changes nothing', () => {
    const base = plan('a', '2026-12-08T10:00', { calendarSequence: 3 })
    assert.equal(applyPlanChanges(base, { when: '2026-12-08T10:00' }).calendarSequence, 3)
    assert.equal(applyPlanChanges(base, { title: base.title }).calendarSequence, 3)
    assert.equal(applyPlanChanges(base, { outcome: 'went' }).calendarSequence, 3)
  })

  test('a new name (title, type or area) changes the event: SEQUENCE + 1', () => {
    const base = plan('a', '2026-12-08T10:00', { calendarSequence: 3 })
    assert.equal(applyPlanChanges(base, { title: 'Tacos' }).calendarSequence, 4)
    assert.equal(applyPlanChanges(base, { title: 'Tacos' }).title, 'Tacos')
    assert.equal(applyPlanChanges(base, { type: 'bakery', area: 'Mission' }).calendarSequence, 4)
  })
})

describe('calendarChange', () => {
  const added = plan('a', '2026-12-08T10:00', {
    calendarAddedFor: '2026-12-08T10:00',
    calendarAddedSequence: 0,
  })
  test('renamed after it was added, at the same time', () => {
    assert.equal(calendarChange(added), undefined)
    assert.equal(calendarChange(applyPlanChanges(added, { title: 'Tacos' })), 'renamed')
  })
  test('a move counts first', () => {
    const both = applyPlanChanges(applyPlanChanges(added, { title: 'Tacos' }), {
      when: '2026-12-15T10:00',
    })
    assert.equal(calendarChange(both), 'moved')
  })
  test('plans added before renames counted only notice moves', () => {
    const old = { ...added, calendarAddedSequence: undefined }
    assert.equal(calendarChange(applyPlanChanges(old, { title: 'Tacos' })), undefined)
  })
  test('Home offers a rename once, until Not now', () => {
    const renamed = { ...applyPlanChanges(added, { title: 'Tacos' }), when: '2099-01-01T10:00' }
    renamed.calendarAddedFor = renamed.when
    assert.equal(findCalendarUpdate([renamed], '2026-12-01T09:00')?.id, 'a')
    const dismissed = {
      ...renamed,
      calendarDismissedFor: renamed.when,
      calendarDismissedSequence: renamed.calendarSequence,
    }
    assert.equal(findCalendarUpdate([dismissed], '2026-12-01T09:00'), undefined)
    const again = applyPlanChanges(dismissed, { title: 'Taqueria' })
    assert.equal(findCalendarUpdate([again], '2026-12-01T09:00')?.id, 'a')
  })
})

describe('calendarOutOfDate', () => {
  test('only once a plan added to the calendar has moved', () => {
    assert.equal(calendarOutOfDate(plan('a', '2026-12-08T10:00')), false)
    const added = plan('a', '2026-12-08T10:00', { calendarAddedFor: '2026-12-08T10:00' })
    assert.equal(calendarOutOfDate(added), false)
    assert.equal(calendarOutOfDate({ ...added, when: '2026-12-15T10:00' }), true)
    assert.equal(calendarOutOfDate({ ...added, when: null }), false)
  })
})

describe('findCalendarUpdate', () => {
  const moved = (id: string, when: string, extra: Partial<TestPlan> = {}) =>
    plan(id, when, { calendarAddedFor: '2026-12-08T10:00', ...extra })

  test('a moved plan that was added to the calendar; the soonest first', () => {
    const later = moved('later', '2026-12-20T10:00')
    const sooner = moved('sooner', '2026-12-15T10:00')
    assert.equal(findCalendarUpdate([later, sooner], now)?.id, 'sooner')
  })

  test('never for plans never added, resolved, past, or dismissed at this time', () => {
    assert.equal(findCalendarUpdate([plan('a', '2026-12-15T10:00')], now), undefined)
    assert.equal(
      findCalendarUpdate([moved('a', '2026-12-15T10:00', { outcome: 'released' })], now),
      undefined,
    )
    assert.equal(findCalendarUpdate([moved('a', '2026-12-07T08:00')], now), undefined)
    const dismissed = moved('a', '2026-12-15T10:00', { calendarDismissedFor: '2026-12-15T10:00' })
    assert.equal(findCalendarUpdate([dismissed], now), undefined)
    // Moved again after "Not now": offered again.
    assert.equal(findCalendarUpdate([{ ...dismissed, when: '2026-12-22T10:00' }], now)?.id, 'a')
  })
})
