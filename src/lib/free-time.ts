// Free-time engine: finds free windows in a week of commitments and plans, and suggests
// plan times that fit a plan's type and opening hours. Pure and dependency-free, so it can
// be unit-tested with `node --test` (see free-time.test.ts).
//
// All times are local wall-clock strings, as used across the app: dates "YYYY-MM-DD",
// datetimes "YYYY-MM-DDTHH:MM", times "HH:MM". Calendar maths runs on UTC dates and
// minutes past midnight, so daylight-saving changes can't shift anything.

// A commitment repeats on `days` every week, except on its `skip` dates. With a `date` it's
// a one-off: it happens on that date only (and `days` is just that date's weekday).
export type CommitmentLike = {
  days: number[]
  start: string
  end: string
  date?: string
  skip?: string[]
}
export type PlanLike = { when: string | null; outcome: string; type?: string }
export type OpenHours = { open: number; close: number } // minutes past midnight
export type FreeWindow = { start: string; end: string } // datetimes, same day
export type Suggestion = {
  when: string // datetime
  freeUntil: string // "HH:MM", the end of the free window
  label: string // "Tomorrow 11:30 AM"
  reason: string // "free until 2 PM"
}
export type TimeClash =
  | { kind: 'closes'; at: number }
  | { kind: 'opens'; at: number }
  | { kind: 'type'; phrase: string }
  | { kind: 'busy' }

export const dayStartMinutes = 8 * 60
export const dayEndMinutes = 22 * 60
export const minWindowMinutes = 90
export const horizonDays = 14
export const suggestionLeadMinutes = 60

const dayMs = 24 * 60 * 60 * 1000
const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const monthNames = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

// ---------- Calendar helpers

const pad = (value: number) => String(value).padStart(2, '0')
const dateMs = (date: string) => {
  const [year, month, day] = date.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}
const formatDate = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export const datePart = (datetime: string) => datetime.slice(0, 10)
export const minutesOf = (time: string) => {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}
export const clock = (minutes: number) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
export const addDays = (date: string, days: number) => formatDate(dateMs(date) + days * dayMs)
export const weekdayOf = (date: string) => new Date(dateMs(date)).getUTCDay()
export const daysBetween = (from: string, to: string) =>
  Math.round((dateMs(datePart(to)) - dateMs(datePart(from))) / dayMs)

// Adds minutes to a datetime, rolling over days as needed.
export function addMinutes(datetime: string, minutes: number) {
  const total = minutesOf(datetime.slice(11, 16)) + minutes
  const days = Math.floor(total / (24 * 60))
  const rest = total - days * 24 * 60
  return `${addDays(datePart(datetime), days)}T${clock(rest)}`
}
export const laterOf = (a: string, b: string) => (a > b ? a : b)

// ---------- Formatting (always with AM/PM)

// 600 → "10 AM", 690 → "11:30 AM", 1440 → "12 AM" (midnight)
export function formatShortTime(time: number | string) {
  const total = typeof time === 'string' ? minutesOf(time) : time
  const hours24 = Math.floor(total / 60) % 24
  const minutes = total % 60
  const hours12 = hours24 % 12 || 12
  return `${hours12}${minutes ? `:${pad(minutes)}` : ''} ${hours24 < 12 ? 'AM' : 'PM'}`
}

// "Thu, Nov 19"
export function formatPlanDate(date: string) {
  const [, month, day] = date.split('-').map(Number)
  return `${weekdayNames[weekdayOf(date)]}, ${monthNames[month - 1]} ${day}`
}

// "Sat, Nov 21, 4 PM" / "Tue, Nov 17, 11:30 AM"
export function formatPlanDateTime(datetime: string) {
  return `${formatPlanDate(datePart(datetime))}, ${formatShortTime(datetime.slice(11, 16))}`
}

// Chip label relative to now: "Today 4 PM", "Tomorrow 9 AM", "Sat 9 AM", "Nov 28, 9 AM".
export function suggestionLabel(when: string, now: string) {
  const days = daysBetween(now, when)
  const time = formatShortTime(when.slice(11, 16))
  if (days === 0) return `Today ${time}`
  if (days === 1) return `Tomorrow ${time}`
  const date = datePart(when)
  if (days > 1 && days < 7) return `${weekdayNames[weekdayOf(date)]} ${time}`
  const [, month, day] = date.split('-').map(Number)
  return `${monthNames[month - 1]} ${day}, ${time}`
}

// ---------- Plan types

const normalizeType = (type?: string) => (type ?? '').trim().toLowerCase().replace('cafe', 'café')

// Trips block 4 hours; everything else 90 minutes.
export const planMinutes = (type?: string) => (normalizeType(type) === 'trip' ? 240 : 90)

// When each type fits: the whole visit must sit inside one of the ranges.
const typeFits: Record<string, { ranges: [number, number][]; phrase: string }> = {
  bakery: { ranges: [[8 * 60, 12 * 60]], phrase: 'in the morning' },
  café: { ranges: [[8 * 60, 12 * 60]], phrase: 'in the morning' },
  restaurant: {
    ranges: [
      [11 * 60 + 30, 14 * 60],
      [17 * 60 + 30, 21 * 60],
    ],
    phrase: 'at lunch or dinner',
  },
  museum: { ranges: [[10 * 60, 17 * 60]], phrase: 'during the day' },
  outdoors: { ranges: [[8 * 60, 17 * 60]], phrase: 'in daylight' },
  event: { ranges: [[17 * 60, 22 * 60]], phrase: 'in the evening' },
}
const fitRanges = (type?: string): [number, number][] =>
  typeFits[normalizeType(type)]?.ranges ?? [[dayStartMinutes, dayEndMinutes]]

// ---------- Opening hours

const hoursPattern =
  /(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?\s*(?:–|—|-|to|until)\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?/i

const to24 = (hour: number, meridiem: 'am' | 'pm') =>
  meridiem === 'am' ? hour % 12 : (hour % 12) + 12

// Reads "8 AM–5 PM", "Open 8–5 every day", "9am-2pm", "11:30 AM to 10 PM". Null when it
// can't tell; callers then ignore hours rather than guess.
export function parseOpenHours(text?: string | null): OpenHours | null {
  const match = text?.match(hoursPattern)
  if (!match) return null
  const [
    ,
    openHour,
    openMinute = '0',
    openMeridiemRaw,
    closeHour,
    closeMinute = '0',
    closeMeridiemRaw,
  ] = match
  const meridiem = (raw?: string) =>
    raw ? (raw.toLowerCase().startsWith('a') ? 'am' : 'pm') : undefined
  const openMeridiem = meridiem(openMeridiemRaw)
  const closeMeridiem = meridiem(closeMeridiemRaw)
  const oh = Number(openHour)
  const ch = Number(closeHour)
  if (oh > 12 || ch > 12 || oh === 0 || ch === 0) {
    // 24-hour style ("08:00-17:00"): take the numbers as they are.
    if (oh > 23 || ch > 24 || openMeridiem || closeMeridiem) return null
    const open = oh * 60 + Number(openMinute)
    const close = ch * 60 + Number(closeMinute)
    return close - open >= 60 ? { open, close } : null
  }

  let open: number
  let close: number
  if (openMeridiem) open = to24(oh, openMeridiem) * 60
  else if (closeMeridiem) {
    // "11–2 PM" means 11 AM; "5–9 PM" means 5 PM.
    const pmOpen = to24(oh, closeMeridiem) * 60
    open = pmOpen < to24(ch, closeMeridiem) * 60 ? pmOpen : to24(oh, 'am') * 60
  } else open = to24(oh, oh === 12 ? 'pm' : 'am') * 60
  open += Number(openMinute)

  if (closeMeridiem === 'am' && ch === 12) close = 24 * 60 // "12 AM" closing is midnight
  else close = to24(ch, closeMeridiem ?? 'am') * 60
  close += Number(closeMinute)
  // "8–5": 5 means 5 PM. "11 AM–12 AM": closes at midnight.
  while (close <= open) close += 12 * 60
  if (close > 24 * 60) return null
  return close - open >= 60 ? { open, close } : null
}

// ---------- Free windows

type Interval = [number, number]

// Whether a commitment happens on a date: a one-off on its date, a repeating one on its
// weekdays unless that date is skipped.
export function appliesOn(item: CommitmentLike, date: string) {
  if (item.date) return item.date === date
  return item.days.includes(weekdayOf(date)) && !item.skip?.includes(date)
}

function busyIntervals(date: string, commitments: CommitmentLike[], plans: PlanLike[]) {
  const busy: Interval[] = commitments
    .filter((item) => appliesOn(item, date))
    .map((item) => [minutesOf(item.start), minutesOf(item.end)])
  for (const plan of plans) {
    if (plan.outcome !== 'planned' || !plan.when || datePart(plan.when) !== date) continue
    const start = minutesOf(plan.when.slice(11, 16))
    busy.push([start, start + planMinutes(plan.type)])
  }
  return busy.sort((a, b) => a[0] - b[0])
}

// Free windows of at least `minMinutes` between 8 AM and 10 PM, from `from` (default: now)
// for `days` calendar days. Never overlaps a commitment or a planned plan; a window may
// start exactly when a commitment ends.
export function findFreeWindows({
  now,
  commitments,
  plans,
  from,
  days = horizonDays,
  minMinutes = minWindowMinutes,
}: {
  now: string
  commitments: CommitmentLike[]
  plans: PlanLike[]
  from?: string
  days?: number
  minMinutes?: number
}): FreeWindow[] {
  const earliest = from ? laterOf(from, now) : now
  const firstDate = datePart(earliest)
  const windows: FreeWindow[] = []
  for (let offset = 0; offset < days; offset++) {
    const date = addDays(firstDate, offset)
    let cursor = dayStartMinutes
    if (offset === 0) cursor = Math.max(cursor, minutesOf(earliest.slice(11, 16)))
    const gaps: Interval[] = []
    for (const [start, end] of busyIntervals(date, commitments, plans)) {
      if (start > cursor) gaps.push([cursor, Math.min(start, dayEndMinutes)])
      cursor = Math.max(cursor, end)
      if (cursor >= dayEndMinutes) break
    }
    if (cursor < dayEndMinutes) gaps.push([cursor, dayEndMinutes])
    for (const [start, end] of gaps) {
      if (end - start >= minMinutes) {
        windows.push({ start: `${date}T${clock(start)}`, end: `${date}T${clock(end)}` })
      }
    }
  }
  return windows
}

// ---------- Suggestions

const ceilToHalfHour = (minutes: number) => Math.ceil(minutes / 30) * 30

// Earliest start in [lo, hi] for a visit of `length` minutes, on a :00/:30 boundary.
function fitStart(lo: number, hi: number, length: number) {
  const start = ceilToHalfHour(lo)
  return start + length <= hi ? start : null
}

// The best times for a plan: windows that fit its type and opening hours (when known), at
// most one per day, soonest first; trips prefer weekends. Starts at least an hour from now.
export function suggestTimes({
  now,
  commitments,
  plans,
  type,
  hours,
  count = 3,
  from,
  days = horizonDays,
  leadMinutes = suggestionLeadMinutes,
  onDate,
}: {
  now: string
  commitments: CommitmentLike[]
  plans: PlanLike[]
  type?: string
  hours?: OpenHours | null
  count?: number
  from?: string
  days?: number
  leadMinutes?: number
  onDate?: (date: string) => boolean
}): Suggestion[] {
  const length = planMinutes(type)
  const earliest = laterOf(from ?? now, addMinutes(now, leadMinutes))
  const ranges = fitRanges(type)
  const candidates: Suggestion[] = []
  const usedDates = new Set<string>()
  for (const window of findFreeWindows({
    now,
    commitments,
    plans,
    from: earliest,
    days,
    minMinutes: length,
  })) {
    const date = datePart(window.start)
    if (usedDates.has(date) || (onDate && !onDate(date))) continue
    const windowStart = minutesOf(window.start.slice(11, 16))
    const windowEnd = minutesOf(window.end.slice(11, 16))
    for (const [rangeStart, rangeEnd] of ranges) {
      const lo = Math.max(windowStart, rangeStart, hours?.open ?? 0)
      const hi = Math.min(windowEnd, rangeEnd, hours?.close ?? 24 * 60)
      const start = fitStart(lo, hi, length)
      if (start === null) continue
      const when = `${date}T${clock(start)}`
      candidates.push({
        when,
        freeUntil: clock(windowEnd),
        label: suggestionLabel(when, now),
        reason: `free until ${formatShortTime(windowEnd)}`,
      })
      usedDates.add(date)
      break
    }
  }
  if (normalizeType(type) === 'trip') {
    const isWeekend = (when: string) => [0, 6].includes(weekdayOf(datePart(when)))
    candidates.sort(
      (a, b) =>
        Number(isWeekend(b.when)) - Number(isWeekend(a.when)) || a.when.localeCompare(b.when),
    )
  }
  return candidates.slice(0, count)
}

// The coming weekend's dates: today and tomorrow on a Saturday, today on a Sunday,
// otherwise the next Saturday and Sunday.
export function thisWeekendDates(now: string): [string, string] {
  const today = datePart(now)
  const weekday = weekdayOf(today)
  if (weekday === 0) return [today, today]
  const saturday = addDays(today, 6 - weekday)
  return [saturday, addDays(saturday, 1)]
}

export function suggestThisWeekend(
  options: Omit<Parameters<typeof suggestTimes>[0], 'onDate' | 'count'>,
) {
  const [saturday, sunday] = thisWeekendDates(options.now)
  return (
    suggestTimes({
      ...options,
      count: 1,
      onDate: (date) => date >= saturday && date <= sunday,
    })[0] ?? null
  )
}

// "Next week": the first free window that fits, at least 7 days after the plan's time or
// now, whichever is later. Null when nothing fits in the 14 days after that.
export function nextWeekTime({
  now,
  commitments,
  plans,
  when,
  type,
  hours,
}: {
  now: string
  commitments: CommitmentLike[]
  plans: PlanLike[] // without the plan being moved
  when: string | null
  type?: string
  hours?: OpenHours | null
}) {
  const from = addMinutes(laterOf(when ?? now, now), 7 * 24 * 60)
  return suggestTimes({ now, commitments, plans, type, hours, from, count: 1 })[0] ?? null
}

// Whether a plan's chosen time clashes with what's known about it: opening hours, the
// type's usual times, or (for longer plans like trips) the rest of the schedule.
export function findTimeClash({
  when,
  type,
  hours,
  commitments,
  plans,
}: {
  when: string | null
  type?: string
  hours?: OpenHours | null
  commitments: CommitmentLike[]
  plans: PlanLike[] // without this plan
}): TimeClash | null {
  if (!when) return null
  const start = minutesOf(when.slice(11, 16))
  const end = start + planMinutes(type)
  if (hours) {
    if (start < hours.open) return { kind: 'opens', at: hours.open }
    if (end > hours.close) return { kind: 'closes', at: hours.close }
  }
  const fit = typeFits[normalizeType(type)]
  if (fit && !fit.ranges.some(([lo, hi]) => start >= lo && end <= hi)) {
    return { kind: 'type', phrase: fit.phrase }
  }
  const busy = busyIntervals(datePart(when), commitments, plans)
  if (busy.some(([lo, hi]) => start < hi && end > lo)) return { kind: 'busy' }
  return null
}

// ---------- Week changes

// The commitments a plan's time runs into.
function overlapping<C extends CommitmentLike>(plan: PlanLike & { when: string }, week: C[]) {
  const date = datePart(plan.when)
  const start = minutesOf(plan.when.slice(11, 16))
  const end = start + planMinutes(plan.type)
  return week.filter(
    (item) => appliesOn(item, date) && minutesOf(item.start) < end && minutesOf(item.end) > start,
  )
}

// After a week change: the upcoming planned plans that now run into a commitment they didn't
// run into before, soonest first, each with the first new commitment it hits. A clash that
// was already there (say, one you chose to keep) isn't reported again. Commitments are
// compared by title and time, since a rewritten week gets new ids.
export function findNewClashes<P extends PlanLike, C extends CommitmentLike & { title: string }>({
  now,
  before,
  after,
  plans,
}: {
  now: string
  before: C[]
  after: C[]
  plans: P[]
}) {
  const key = (item: C) => `${item.title}|${item.start}|${item.end}`
  const clashes: { plan: P; commitment: C }[] = []
  for (const plan of plans) {
    if (plan.outcome !== 'planned' || !plan.when || plan.when < now) continue
    const timed = plan as P & { when: string }
    const already = new Set(overlapping(timed, before).map(key))
    const commitment = overlapping(timed, after).find((item) => !already.has(key(item)))
    if (commitment) clashes.push({ plan, commitment })
  }
  return clashes.sort((a, b) => (a.plan.when ?? '').localeCompare(b.plan.when ?? ''))
}
