// Unit tests for the API guard (Origin check and per-IP limit). Run with `pnpm test`.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  clientIp,
  createRateLimiter,
  guardRequest,
  isAllowedOrigin,
  productionOrigin,
  rateLimit,
  rateLimitMessage,
} from './api-guard.ts'

const local = {} // not on Vercel
const preview = {
  VERCEL: '1',
  VERCEL_ENV: 'preview',
  VERCEL_URL: 'gonnaai-abc123-team.vercel.app',
  VERCEL_BRANCH_URL: 'gonnaai-git-phase-0-cleanup-team.vercel.app',
}
const production = {
  VERCEL: '1',
  VERCEL_ENV: 'production',
  VERCEL_URL: 'gonnaai-def456-team.vercel.app',
  VERCEL_PROJECT_PRODUCTION_URL: 'gonnaai.vercel.app',
}

const post = (headers: Record<string, string>) =>
  new Request('http://localhost:3000/api/parse-week', { method: 'POST', headers })

describe('isAllowedOrigin', () => {
  test('production is always allowed', () => {
    for (const env of [local, preview, production])
      assert.ok(isAllowedOrigin(productionOrigin, env))
  })

  test('this deployment’s own Vercel addresses', () => {
    assert.ok(isAllowedOrigin('https://gonnaai-abc123-team.vercel.app', preview))
    assert.ok(isAllowedOrigin('https://gonnaai-git-phase-0-cleanup-team.vercel.app', preview))
    assert.ok(isAllowedOrigin('https://gonnaai-def456-team.vercel.app', production))
    // Another project's preview, or plain http, isn't.
    assert.ok(!isAllowedOrigin('https://someone-else-abc123.vercel.app', preview))
    assert.ok(!isAllowedOrigin('http://gonnaai-abc123-team.vercel.app', preview))
  })

  test('localhost only when not on Vercel', () => {
    for (const origin of ['http://localhost:3000', 'http://127.0.0.1:3000', 'http://localhost'])
      assert.ok(isAllowedOrigin(origin, local), origin)
    assert.ok(!isAllowedOrigin('http://localhost:3000', preview))
    assert.ok(!isAllowedOrigin('http://localhost:3000', production))
    assert.ok(!isAllowedOrigin('http://localhost.evil.com', local))
  })

  test('missing, foreign or look-alike origins are refused', () => {
    for (const origin of [
      null,
      '',
      'null',
      'https://evil.example',
      'https://gonnaai.vercel.app.evil.example',
      'https://gonnaai.vercel.app:8443',
    ])
      assert.ok(!isAllowedOrigin(origin, production), String(origin))
  })
})

describe('clientIp', () => {
  test('x-real-ip, then the first x-forwarded-for, then unknown', () => {
    assert.equal(clientIp(new Headers({ 'x-real-ip': '1.2.3.4' })), '1.2.3.4')
    assert.equal(clientIp(new Headers({ 'x-forwarded-for': '5.6.7.8, 10.0.0.1' })), '5.6.7.8')
    assert.equal(clientIp(new Headers()), 'unknown')
  })
})

describe('createRateLimiter', () => {
  test('allows max per window per IP, then says when to retry', () => {
    const limiter = createRateLimiter({ max: 3, windowMs: 60_000 })
    const start = 1_000_000
    for (let i = 0; i < 3; i++) assert.deepEqual(limiter.take('a', start + i), { ok: true })
    assert.deepEqual(limiter.take('a', start + 30_000), { ok: false, retryAfter: 30 })
    // Another IP has its own count.
    assert.deepEqual(limiter.take('b', start + 30_000), { ok: true })
    // A new window after the first one ends.
    assert.deepEqual(limiter.take('a', start + 60_000), { ok: true })
  })

  test('an IP is forgotten once its hour is over', () => {
    const limiter = createRateLimiter({ max: 3, windowMs: 60_000 })
    limiter.take('1.1.1.1', 0)
    limiter.take('2.2.2.2', 30_000)
    assert.equal(limiter.size(), 2)
    limiter.take('3.3.3.3', 60_000)
    assert.equal(limiter.size(), 2, 'the first IP is gone as soon as its window ends')
    limiter.take('3.3.3.3', 120_000)
    assert.equal(limiter.size(), 1)
  })

  test('the default is 60 an hour', () => {
    assert.deepEqual(rateLimit, { max: 60, windowMs: 3_600_000 })
    const limiter = createRateLimiter()
    for (let i = 0; i < 60; i++) assert.ok(limiter.take('ip', 0).ok)
    assert.deepEqual(limiter.take('ip', 0), { ok: false, retryAfter: 3600 })
  })
})

describe('rateLimitMessage', () => {
  test('says when to try again, in minutes', () => {
    assert.equal(
      rateLimitMessage(30),
      'Gonna has had a lot of requests from your network. Try again in a minute. Your plans are safe.',
    )
    assert.match(rateLimitMessage(3600), /Try again in 60 minutes\./)
  })
})

describe('guardRequest', () => {
  test('null for an allowed origin under the limit', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000 })
    const request = post({ origin: 'http://localhost:3000' })
    assert.equal(guardRequest(request, { env: local, limiter, now: 0 }), null)
  })

  test('403 for a foreign or missing origin, without using up the limit', async () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 60_000 })
    const refusedHeaders: Record<string, string>[] = [{ origin: 'https://evil.example' }, {}]
    for (const headers of refusedHeaders) {
      const response = guardRequest(post(headers), { env: production, limiter, now: 0 })
      assert.equal(response?.status, 403)
      assert.deepEqual(await response?.json(), { error: 'Not allowed.' })
    }
    const ok = post({ origin: productionOrigin, 'x-real-ip': '1.2.3.4' })
    assert.equal(guardRequest(ok, { env: production, limiter, now: 0 }), null)
  })

  test('429 with Retry-After and a friendly message once the IP is over the limit', async () => {
    const limiter = createRateLimiter({ max: 2, windowMs: 60 * 60 * 1000 })
    const request = () => post({ origin: productionOrigin, 'x-real-ip': '9.9.9.9' })
    assert.equal(guardRequest(request(), { env: production, limiter, now: 0 }), null)
    assert.equal(guardRequest(request(), { env: production, limiter, now: 0 }), null)
    const refused = guardRequest(request(), { env: production, limiter, now: 15 * 60 * 1000 })
    assert.equal(refused?.status, 429)
    assert.equal(refused?.headers.get('Retry-After'), '2700')
    assert.match((await refused?.json()).error, /Try again in 45 minutes\./)
  })
})
