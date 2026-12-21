// Unit tests for AI step failures. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  failureFromStatus,
  offlineMessage,
  readNothing,
  retryClock,
  screenshotFailureMessage,
  weekFailureMessage,
} from './ai-failure.ts'

// 3:12:30 PM in the machine's time zone.
const now = new Date(2026, 11, 7, 15, 12, 30)

describe('retryClock', () => {
  test('now plus Retry-After, rounded up to the minute', () => {
    assert.equal(retryClock('1650', now), '3:40 PM')
    assert.equal(retryClock('30', now), '3:14 PM')
  })
  test('an hour when the header is missing or unreadable', () => {
    assert.equal(retryClock(null, now), '4:13 PM')
    assert.equal(retryClock('soon', now), '4:13 PM')
  })
})

describe('failureFromStatus', () => {
  test('429 says when, 400 is unreadable, the rest is down', () => {
    assert.deepEqual(failureFromStatus(429, '1650', now), { kind: 'busy', retryAt: '3:40 PM' })
    assert.deepEqual(failureFromStatus(400, null, now), { kind: 'unreadable' })
    for (const status of [500, 502, 503, 504])
      assert.deepEqual(failureFromStatus(status, null, now), { kind: 'down' })
  })
  test('a reply that read nothing', () => {
    assert.equal(readNothing({ name: { value: '' }, area: { value: ' ' } }), true)
    assert.equal(readNothing({ name: { value: '' }, area: { value: 'Mission' } }), false)
  })
})

describe('messages', () => {
  test('screenshot', () => {
    assert.equal(screenshotFailureMessage({ kind: 'offline' }), offlineMessage)
    assert.equal(
      screenshotFailureMessage({ kind: 'busy', retryAt: '3:40 PM' }),
      'Too many tries. Try again after 3:40 PM.',
    )
    assert.equal(
      screenshotFailureMessage({ kind: 'unreadable' }),
      'Gonna couldn’t read this screenshot. Try a clearer one, or name it yourself.',
    )
    assert.match(screenshotFailureMessage({ kind: 'down' }), /Try again, or name it yourself/)
  })
  test('My week keeps its message, and says when after a 429', () => {
    assert.equal(
      weekFailureMessage({ kind: 'down' }),
      'Couldn’t read that. Try again, or change your week below.',
    )
    assert.equal(
      weekFailureMessage({ kind: 'busy', retryAt: '3:40 PM' }),
      'Too many tries. Try again after 3:40 PM.',
    )
  })
})
