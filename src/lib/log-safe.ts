// What the API routes may log about a failed read: never text that could come from a
// screenshot, a week or the AI's reply. Our own errors carry fixed messages, which are safe;
// anything else (a JSON.parse error quotes the reply it failed on) is logged by its type only.
// Pure; unit-tested in log-safe.test.ts.

export const unusableStopReason = (reason: string) => `Unusable stop reason: ${reason}`
export const missingOutput = 'Missing structured output'
export const invalidOutput = 'Invalid structured output'

const safeMessages = new Set([
  missingOutput,
  invalidOutput,
  unusableStopReason('refusal'),
  unusableStopReason('max_tokens'),
])

export function failureReason(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown'
  return safeMessages.has(error.message) ? error.message : error.name || 'Error'
}
