// Cheap protection for the two routes that spend Anthropic credits (/api/analyze-reel and
// /api/parse-week), without a paid service. Server-only; pure apart from the default store.
//
// 1. Origin: only Gonna's own pages may call the routes. Browsers always send Origin on a
//    POST and pages can't fake it, so this stops other websites from using the API. A script
//    (curl) can send any Origin it likes, so this is not a lock: the per-IP limit below and
//    the spending limit on the Anthropic account are what cap the cost.
// 2. A per-IP limit: `rateLimit.max` requests per `rateLimit.windowMs`, shared by both routes.

export const productionOrigin = 'https://gonnaai.vercel.app'

// 60 an hour, not fewer: usability sessions on campus Wi-Fi and reviewers on a university
// network can share one IP.
export const rateLimit = { max: 60, windowMs: 60 * 60 * 1000 }

export const forbiddenError = 'Not allowed.'

type Env = Partial<Record<string, string | undefined>>

// The origins allowed to call the API: production, this deployment's own Vercel addresses
// (preview and production aliases, from Vercel's system variables, so no team name is
// hard-coded), and localhost when not running on Vercel.
export function allowedOrigins(env: Env = process.env): Set<string> {
  const origins = new Set([productionOrigin])
  for (const host of [env.VERCEL_URL, env.VERCEL_BRANCH_URL, env.VERCEL_PROJECT_PRODUCTION_URL])
    if (host) origins.add(`https://${host}`)
  return origins
}

const localOrigin = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/

export function isAllowedOrigin(origin: string | null, env: Env = process.env): boolean {
  if (!origin) return false
  if (allowedOrigins(env).has(origin)) return true
  return !env.VERCEL && localOrigin.test(origin)
}

// The caller's IP. On Vercel, x-real-ip and x-forwarded-for are set by Vercel's edge, which
// overwrites whatever the client sent.
export function clientIp(headers: Headers): string {
  return (
    headers.get('x-real-ip')?.trim() ||
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  )
}

type Bucket = { count: number; resetAt: number }

// A fixed window per IP: the first request starts an hour, and the count resets after it.
// An IP is kept only while its hour runs: every request first forgets the ones whose hour is
// over, so no address stays in memory longer than an hour (the privacy note says so).
//
// Best effort only: the counts live in this function instance's memory. On Vercel's
// serverless functions each instance keeps its own counts, and an instance can be recycled
// at any time, which resets them. That's enough to slow down one person hammering the
// routes from a demo; it is not a guarantee. A shared store (for example Upstash Redis)
// would make it exact.
export function createRateLimiter({ max, windowMs } = rateLimit) {
  const buckets = new Map<string, Bucket>()
  return {
    // `retryAfter` is in whole seconds, only when the request is refused.
    take(key: string, now = Date.now()): { ok: true } | { ok: false; retryAfter: number } {
      for (const [ip, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(ip)
      let bucket = buckets.get(key)
      if (!bucket) {
        bucket = { count: 0, resetAt: now + windowMs }
        buckets.set(key, bucket)
      }
      if (bucket.count >= max) {
        return { ok: false, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) }
      }
      bucket.count++
      return { ok: true }
    },
    // How many IPs are held right now (for the tests).
    size: () => buckets.size,
  }
}

export type RateLimiter = ReturnType<typeof createRateLimiter>

// One limiter for both routes. They are separate functions on Vercel, so in practice each
// route may count on its own; locally they share it.
const sharedLimiter = createRateLimiter()

export function rateLimitMessage(retryAfter: number) {
  const minutes = Math.ceil(retryAfter / 60)
  return `Gonna has had a lot of requests from your network. Try again in ${
    minutes <= 1 ? 'a minute' : `${minutes} minutes`
  }. Your plans are safe.`
}

// Run first in each route: a Response to send back (403 or 429), or null to go on.
export function guardRequest(
  request: Request,
  {
    env = process.env,
    limiter = sharedLimiter,
    now = Date.now(),
  }: { env?: Env; limiter?: RateLimiter; now?: number } = {},
): Response | null {
  if (!isAllowedOrigin(request.headers.get('origin'), env)) {
    return Response.json({ error: forbiddenError }, { status: 403 })
  }
  const taken = limiter.take(clientIp(request.headers), now)
  if (!taken.ok) {
    return Response.json(
      { error: rateLimitMessage(taken.retryAfter) },
      { status: 429, headers: { 'Retry-After': String(taken.retryAfter) } },
    )
  }
  return null
}
