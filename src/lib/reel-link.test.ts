// Unit tests for shared reel links (/save?u= and the in-app link field). Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { describeReelLink, parseReelLink } from './reel-link.ts'

// What /save?u= hands to parseReelLink: the query string, decoded once (as the page's
// searchParams are). The iOS Shortcut URL-encodes the shared link before adding it.
const fromSaveUrl = (query: string) => new URLSearchParams(query).get('u') ?? undefined
const viaShortcut = (link: string) => fromSaveUrl(`u=${encodeURIComponent(link)}`)

const reel = 'https://www.instagram.com/reel/C8xAbc123/'
const withQuery = `${reel}?igsh=MWQ1ZGUxMzBkMA==`
const withTracking = `${reel}?utm_source=ig_web_copy_link&igsh=MWQ1ZGUxMzBkMA==`
const post = 'https://www.instagram.com/p/C9yDef456/?img_index=2'

describe('parseReelLink with Instagram links', () => {
  test('a reel link without a query string', () => {
    assert.equal(parseReelLink(viaShortcut(reel)), reel)
  })

  test('with ?igsh= and with several parameters, kept as they are', () => {
    assert.equal(parseReelLink(viaShortcut(withQuery)), withQuery)
    assert.equal(parseReelLink(viaShortcut(withTracking)), withTracking)
    assert.equal(parseReelLink(viaShortcut(post)), post)
  })

  test('encoded twice, or not encoded at all', () => {
    assert.equal(
      parseReelLink(fromSaveUrl(`u=${encodeURIComponent(encodeURIComponent(withQuery))}`)),
      withQuery,
    )
    // Unencoded, a second parameter is cut off at "&", but the reel link itself survives.
    assert.equal(
      parseReelLink(fromSaveUrl(`u=${withTracking}`)),
      `${reel}?utm_source=ig_web_copy_link`,
    )
    assert.equal(parseReelLink(fromSaveUrl(`u=${reel}`)), reel)
  })

  test('without https://, or with surrounding spaces', () => {
    assert.equal(
      parseReelLink('instagram.com/reel/C8xAbc123/'),
      'https://instagram.com/reel/C8xAbc123/',
    )
    assert.equal(parseReelLink(`  ${withQuery}\n`), withQuery)
  })

  test('only http(s) links with a real host', () => {
    assert.equal(parseReelLink('javascript:alert(1)'), null)
    assert.equal(parseReelLink('ftp://instagram.com/reel/x'), null)
    assert.equal(parseReelLink('localhost/reel'), null)
    assert.equal(parseReelLink(''), null)
    assert.equal(parseReelLink(undefined), null)
    assert.equal(parseReelLink(`${reel}?x=${'a'.repeat(2048)}`), null)
  })

  test('the label leaves out the query string', () => {
    assert.deepEqual(describeReelLink(withTracking), {
      host: 'instagram.com',
      label: 'instagram.com/reel/C8xAbc123',
    })
  })
})
