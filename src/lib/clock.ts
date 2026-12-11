// The device's local time in the app's format, "YYYY-MM-DDTHH:MM" (what free-time.ts and
// outcomes.ts expect). Pure; unit-tested in clock.test.ts.

// How often the real clock re-reads the time while the app is open.
export const realClockTickMs = 30_000

const pad = (value: number) => String(value).padStart(2, '0')

export function formatLocal(date: Date): string {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  )
}
