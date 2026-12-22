// Unit tests for Home's "Add Gonna to your Home Screen" tip. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isIphoneSafari, showHomeScreenTip } from './home-screen.ts'

const safari =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'

test('iPhone Safari only', () => {
  assert.equal(isIphoneSafari(safari), true)
  assert.equal(isIphoneSafari(safari.replace('Version/26.1', 'CriOS/143.0')), false, 'Chrome')
  assert.equal(isIphoneSafari(safari.replace('Version/26.1', 'FxiOS/146.0')), false, 'Firefox')
  assert.equal(isIphoneSafari(safari.replace('Version/26.1', 'EdgiOS/143.0')), false, 'Edge')
  assert.equal(isIphoneSafari(safari.replace('Version/26.1', 'GSA/400.0')), false, 'Google app')
  assert.equal(isIphoneSafari(safari.replace(/iPhone/g, 'iPad')), false, 'iPad')
  assert.equal(
    isIphoneSafari(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
    ),
    false,
    'Mac Safari',
  )
})

test('after the first plan, outside the Home Screen, until dismissed', () => {
  const tip = { userAgent: safari, standalone: false, planCount: 1, dismissed: false }
  assert.equal(showHomeScreenTip(tip), true)
  assert.equal(showHomeScreenTip({ ...tip, planCount: 0 }), false)
  assert.equal(showHomeScreenTip({ ...tip, standalone: true }), false)
  assert.equal(showHomeScreenTip({ ...tip, dismissed: true }), false)
})
