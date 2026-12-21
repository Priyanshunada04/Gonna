// Unit tests for plan names and link kinds. Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { hasName, linkNoun, oldPlaceholderTitle, planLabel, readLabel } from './plan-name.ts'
import { fromReelApp, linkKind, linkLabel } from './reel-link.ts'

describe('linkKind', () => {
  test('Instagram reels, posts, IGTV and share links', () => {
    for (const href of [
      'https://www.instagram.com/reel/C8xAbc123/',
      'https://instagram.com/reels/C8xAbc123/',
      'https://www.instagram.com/p/C9yDef456/?img_index=2',
      'https://www.instagram.com/tv/C1/',
      'https://www.instagram.com/share/reel/BAabc/',
      'https://m.instagram.com/reel/C8x/',
    ])
      assert.equal(linkKind(href), 'instagram', href)
  })
  test('TikTok videos and short links', () => {
    for (const href of [
      'https://www.tiktok.com/@someone/video/7312345678901234567',
      'https://vm.tiktok.com/ZMabc123/',
      'https://vt.tiktok.com/ZSabc123/',
      'https://www.tiktok.com/t/ZTabc123/',
    ])
      assert.equal(linkKind(href), 'tiktok', href)
  })
  test('anything else is a link', () => {
    for (const href of [
      'https://www.linkedin.com/posts/someone_activity-123',
      'https://www.instagram.com/',
      'https://www.instagram.com/someone/',
      'https://www.tiktok.com/@someone',
      'https://example.com/reel/123',
      'not a url',
    ])
      assert.equal(linkKind(href), 'link', href)
    assert.equal(fromReelApp('https://www.linkedin.com/feed/'), false)
    assert.equal(fromReelApp('https://www.instagram.com/'), true)
  })
  test('labels', () => {
    assert.equal(linkLabel('https://www.instagram.com/reel/C8x/'), 'Instagram reel')
    assert.equal(linkLabel('https://vm.tiktok.com/ZMabc/'), 'TikTok reel')
    assert.equal(linkLabel('https://www.linkedin.com/posts/x'), 'Link from linkedin.com')
  })
})

describe('plan names', () => {
  const plan = { title: '', type: '', area: '', reelUrl: 'https://www.instagram.com/reel/C8x/' }
  test('no name, and the old "Saved reel", mean unnamed', () => {
    assert.equal(hasName(''), false)
    assert.equal(hasName('  '), false)
    assert.equal(hasName(oldPlaceholderTitle), false)
    assert.equal(hasName('Sunset hike'), true)
  })
  test('the name, else what was read, else the link', () => {
    assert.equal(planLabel({ ...plan, title: ' Sunset hike ' }), 'Sunset hike')
    assert.equal(planLabel({ ...plan, type: 'bakery', area: 'Mission' }), 'Bakery · Mission')
    assert.equal(planLabel({ ...plan, title: oldPlaceholderTitle, area: 'Mission' }), 'Mission')
    assert.equal(planLabel(plan), 'Instagram reel')
    assert.equal(
      planLabel({ ...plan, reelUrl: 'https://www.linkedin.com/posts/x' }),
      'Link from linkedin.com',
    )
    assert.equal(planLabel({ ...plan, reelUrl: '' }), 'Gonna plan')
    assert.equal(readLabel({ type: 'gym', area: '' }), 'Gym')
  })
  test('reel or link', () => {
    assert.equal(linkNoun(plan), 'reel')
    assert.equal(linkNoun({ reelUrl: 'https://www.linkedin.com/posts/x' }), 'link')
    // The demo's seed plans link to Instagram's home page: still a reel in the copy.
    assert.equal(linkNoun({ reelUrl: 'https://www.instagram.com/' }), 'reel')
  })
})
