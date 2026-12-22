import { formatShortTime } from './free-time.ts'

// When an AI step (reading a screenshot, reading My week) can't finish, what went wrong and
// what to say. The plan itself is never at risk: it is saved before any AI step. Pure;
// unit-tested in ai-failure.test.ts.

export type AiFailure =
  | { kind: 'offline' }
  // 429: too many tries from this network; `retryAt` is a clock time, "3:40 PM".
  | { kind: 'busy'; retryAt: string }
  // 400, or a reply that read nothing: the input itself couldn't be read.
  | { kind: 'unreadable' }
  // Anything else: the AI or the server is down, or it took too long.
  | { kind: 'down' }

// The browser gives up after 45 s (the server allows two tries of 25 s), and says it's
// taking longer than usual after 15 s.
export const aiTimeoutMs = 45_000
export const slowAfterMs = 15_000

export const offlineMessage =
  'You’re offline. This needs the internet; it’ll work when you’re back.'

// "3:40 PM": now plus Retry-After (whole seconds), rounded up to the next minute.
export function retryClock(retryAfter: string | null, now: Date) {
  const seconds = Math.max(60, Number.parseInt(retryAfter ?? '', 10) || 3600)
  const at = new Date(Math.ceil((now.getTime() + seconds * 1000) / 60_000) * 60_000)
  return formatShortTime(at.getHours() * 60 + at.getMinutes())
}

export function failureFromStatus(status: number, retryAfter: string | null, now: Date): AiFailure {
  if (status === 429) return { kind: 'busy', retryAt: retryClock(retryAfter, now) }
  if (status === 400) return { kind: 'unreadable' }
  return { kind: 'down' }
}

// A screenshot reply with nothing in it: as unreadable as a 400.
export const readNothing = (result: Record<string, { value: string }>) =>
  Object.values(result).every((field) => !field.value.trim())

export function screenshotFailureMessage(failure: AiFailure) {
  switch (failure.kind) {
    case 'offline':
      return offlineMessage
    case 'busy':
      return `Too many tries. Try again after ${failure.retryAt}.`
    case 'unreadable':
      return 'Gonna couldn’t read this screenshot. Try a clearer one, or name it yourself.'
    case 'down':
      return 'Gonna couldn’t reach its AI just now. Try again, or name it yourself.'
  }
}

export function weekFailureMessage(failure: AiFailure) {
  switch (failure.kind) {
    case 'offline':
      return offlineMessage
    case 'busy':
      return `Too many tries. Try again after ${failure.retryAt}.`
    default:
      return 'Couldn’t read that. Try again, or change your week below.'
  }
}
