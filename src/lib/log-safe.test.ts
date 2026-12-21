// Unit tests for what the API routes log about a failure. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { failureReason, invalidOutput, missingOutput, unusableStopReason } from './log-safe.ts'

test('our own fixed messages are logged as they are', () => {
  assert.equal(failureReason(new Error(missingOutput)), missingOutput)
  assert.equal(failureReason(new Error(invalidOutput)), invalidOutput)
  assert.equal(
    failureReason(new Error(unusableStopReason('refusal'))),
    'Unusable stop reason: refusal',
  )
})

test('a JSON error is logged by its type, never the reply it quotes', () => {
  let error: unknown
  try {
    JSON.parse('Gym Mon Wed Fri 7-8 AM')
  } catch (caught) {
    error = caught
  }
  assert.match(String((error as Error).message), /Gym/, 'Node quotes the text it failed on')
  assert.equal(failureReason(error), 'SyntaxError')
  assert.equal(failureReason(new TypeError('Tartine Manufactory')), 'TypeError')
  assert.equal(failureReason('Tartine'), 'unknown')
})
