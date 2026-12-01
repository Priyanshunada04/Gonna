import { formatPlanDate } from '@/lib/free-time'
import { type CurrentWeekItem } from '@/lib/parse-week'
import { type Commitment, formatTime } from '@/lib/plans'

export const parseWeekURL = '/api/parse-week'

// parse-week speaks in commitment types; the app's marks call a shift `work`.
export const toWeekItem = ({
  id,
  title,
  days,
  start,
  end,
  kind,
  date,
  skip,
}: Commitment): CurrentWeekItem => ({
  id,
  title,
  type: kind === 'work' ? 'shift' : kind,
  days,
  start,
  end,
  date: date ?? '',
  skip: skip ?? [],
})

export const kindOf = (type: CurrentWeekItem['type']): Commitment['kind'] =>
  type === 'shift' ? 'work' : type

export const fromWeekItem = ({
  id,
  title,
  type,
  days,
  start,
  end,
  date,
  skip,
}: CurrentWeekItem) => {
  const item: Commitment = { id, title, days, start, end, kind: kindOf(type) }
  if (date) item.date = date
  if (skip.length) item.skip = skip
  return item
}

export const weekdayShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

// One-offs that have passed are kept but not shown.
export const isUpcoming = (item: { date?: string }, today: string) =>
  !item.date || item.date >= today

// "Mon, Wed · 9:00 AM–1:00 PM", "Thu, Nov 19 · 2:00 PM–4:00 PM", "… · not Wed, Nov 18"
export function describeCommitment(
  item: { days: number[]; start: string; end: string; date?: string; skip?: string[] },
  today: string,
) {
  const when = item.date
    ? formatPlanDate(item.date)
    : item.days.map((day) => weekdayShort[day]).join(', ')
  const time = item.start
    ? `${formatTime(`2026-11-15T${item.start}`)}–${formatTime(`2026-11-15T${item.end}`)}`
    : 'time to pick'
  const skipped = (item.skip ?? []).filter((date) => date >= today)
  return `${when} · ${time}${skipped.length ? ` · not ${skipped.map(formatPlanDate).join(', ')}` : ''}`
}
