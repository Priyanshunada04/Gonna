// Unit tests for plan outcomes. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { asksStillWant, findCheckInPlan, monthStats } from './outcomes.ts'

const plan = (when: string | null, extra = {}) => ({
  when,
  outcome: 'planned',
  pushCount: 0,
  ...extra,
})

describe('findCheckInPlan', () => {
  const morning = { id: 'morning', ...plan('2026-11-17T08:00') }
  const evening = { id: 'evening', ...plan('2026-11-17T21:00') }
  const tomorrow = { id: 'tomorrow', ...plan('2026-11-18T08:00') }
  const plans = [evening, tomorrow, morning]

  test('not before 8 PM', () => {
    assert.equal(findCheckInPlan(plans, '2026-11-17T19:59'), undefined)
  })

  test('at 8 PM: today’s plan that has happened, soonest first', () => {
    assert.equal(findCheckInPlan(plans, '2026-11-17T20:00')?.id, 'morning')
  })

  test('a later plan is asked about once its time has passed', () => {
    const done = { ...morning, outcome: 'went' }
    assert.equal(findCheckInPlan([done, evening], '2026-11-17T20:30'), undefined)
    assert.equal(findCheckInPlan([done, evening], '2026-11-17T21:00')?.id, 'evening')
  })

  test('only on the plan’s day, and only with no outcome', () => {
    assert.equal(findCheckInPlan([morning], '2026-11-18T20:00'), undefined)
    assert.equal(
      findCheckInPlan([{ ...morning, outcome: 'not-this-time' }], '2026-11-17T20:00'),
      undefined,
    )
    assert.equal(findCheckInPlan([plan(null)], '2026-11-17T20:00'), undefined)
  })
})

describe('asksStillWant', () => {
  test('from the third push', () => {
    assert.equal(asksStillWant(plan('2026-11-17T08:00', { pushCount: 2 })), false)
    assert.equal(asksStillWant(plan('2026-11-17T08:00', { pushCount: 3 })), true)
  })

  test('Keep quiets it until the next push', () => {
    assert.equal(asksStillWant(plan('2026-11-17T08:00', { pushCount: 3, keptAtPush: 3 })), false)
    assert.equal(asksStillWant(plan('2026-11-17T08:00', { pushCount: 4, keptAtPush: 3 })), true)
  })

  test('not once it has an outcome', () => {
    assert.equal(
      asksStillWant(plan('2026-11-17T08:00', { pushCount: 3, outcome: 'released' })),
      false,
    )
  })
})

describe('monthStats', () => {
  const now = '2026-11-20T09:00'
  test('nothing recorded: all zero', () => {
    assert.deepEqual(monthStats([plan('2026-11-17T08:00')], now), {
      resolved: 0,
      went: 0,
      cleared: 0,
    })
  })

  test('counts this month’s outcomes only', () => {
    const plans = [
      plan('2026-11-17T08:00', { outcome: 'went', resolvedAt: '2026-11-17T20:00' }),
      plan('2026-11-18T08:00', { outcome: 'not-this-time', resolvedAt: '2026-11-18T20:00' }),
      plan('2026-11-19T08:00', { outcome: 'released', resolvedAt: '2026-11-19T10:00' }),
      plan('2026-10-30T08:00', { outcome: 'went', resolvedAt: '2026-10-30T20:00' }), // last month
      plan('2026-11-02T08:00', { outcome: 'went' }), // no date recorded: not counted
      plan('2026-11-21T08:00'), // still planned
    ]
    assert.deepEqual(monthStats(plans, now), { resolved: 3, went: 1, cleared: 1 })
  })
})
