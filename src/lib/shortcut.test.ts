// Unit tests for the iOS Shortcut link. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { shortcutAvailable, shortcutInstallUrl } from './shortcut.ts'

describe('shortcutAvailable', () => {
  test('hidden until a real iCloud Shortcuts link is set', () => {
    assert.equal(shortcutInstallUrl, '')
    assert.equal(shortcutAvailable(), false)
    assert.equal(shortcutAvailable(''), false)
    assert.equal(shortcutAvailable('[iCloud link]'), false)
    assert.equal(shortcutAvailable('https://www.icloud.com/shortcuts/'), false)
    assert.equal(
      shortcutAvailable('https://example.com/shortcuts/0123456789abcdef0123456789abcdef'),
      false,
    )
  })

  test('shown for an iCloud Shortcuts link', () => {
    assert.equal(
      shortcutAvailable('https://www.icloud.com/shortcuts/0123456789abcdef0123456789abcdef'),
      true,
    )
  })
})
