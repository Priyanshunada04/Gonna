import {
  addMinutes,
  appliesOn,
  datePart,
  formatPlanDateTime,
  formatShortTime,
  minutesOf,
  nextWeekTime,
  parseOpenHours,
} from '@/lib/free-time'
import { placeholderTitle } from '@/lib/ics'
import { myWeekCommitments } from '@/lib/my-week'
import { describeReelLink, parseReelLink } from '@/lib/reel-link'
import { type CheckInLead } from '@/lib/settings'

export const museumImage =
  'https://images.unsplash.com/photo-1784588546615-23063accd909?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=82&w=500'

export const trailImage =
  'https://images.unsplash.com/photo-1704243439933-df9281fb0e80?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=82&w=500'

export type Commitment = {
  id: string
  title: string
  days: number[]
  start: string
  end: string
  kind: 'class' | 'work' | 'gym' | 'study' | 'other'
  // A one-off on this date ("YYYY-MM-DD"); `days` is then just its weekday.
  date?: string
  // Dates a repeating commitment doesn't happen ("no gym this Wednesday").
  skip?: string[]
}

export type PlanOutcome = 'planned' | 'went' | 'not-this-time' | 'released'

export type Plan = {
  id: string
  title: string
  type: string
  area: string
  detail: string
  // "YYYY-MM-DDTHH:MM", or null for Someday: no date, no check-in, no notification.
  when: string | null
  pushCount: number
  outcome: PlanOutcome
  image: string
  reelUrl: string
  savedAt: string
  // Time of day ("HH:MM") you're free until, from the free window the plan was saved into.
  freeUntil?: string
  // Opening hours as read from the screenshot ("8 AM–5 PM"), for fitting times.
  hours?: string
  // Demo-clock time the outcome was recorded; Home's "This month" counts these.
  resolvedAt?: string
  // pushCount when "Keep" was tapped on "Still want this?"; it asks again after a push.
  keptAtPush?: number
  // Real mode: when "Did you make it?" was shown (it's asked once), and the time whose Home
  // banner got "Not now" (a moved plan shows its banner again).
  checkInAskedAt?: string
  bannerDismissedFor?: string
  // Real mode, "Add to calendar" (src/lib/calendar.ts): the time last added, the move count
  // (the event's SEQUENCE) and the time whose "Add the new time" offer got "Not now".
  calendarAddedFor?: string
  calendarSequence?: number
  calendarDismissedFor?: string
}

export type View =
  | 'home'
  | 'week'
  | 'save'
  | 'quick-save'
  | 'details'
  | 'add-screenshot'
  | 'confirm'
  | 'reschedule'
  | 'lock'
  | 'moment'
  | 'checkin'
  | 'first-run'
  // /plan/<id>: until the plans are read, then the moment card or plan-missing.
  | 'plan-link'
  | 'plan-missing'
  | 'install-shortcut'
  | 'settings'

// The seed week is a made-up student's week (src/lib/my-week.ts), shared with the tests.
export const seedCommitments: Commitment[] = myWeekCommitments.map(({ type, ...item }, index) => ({
  ...item,
  id: `week-${index}`,
  kind: type === 'shift' ? 'work' : type,
}))

export const seedPlans: Plan[] = [
  {
    id: 'sfmoma',
    title: 'SFMOMA student night',
    type: 'Event',
    area: 'SoMa',
    detail: 'Student night · Bring student ID',
    when: '2026-11-19T18:00',
    pushCount: 0,
    outcome: 'planned',
    image: museumImage,
    reelUrl: 'https://www.instagram.com/',
    savedAt: '2026-11-09T18:20',
  },
  {
    id: 'sutro',
    title: 'Mount Sutro trail',
    type: 'Outdoors',
    area: 'Inner Sunset',
    detail: 'Historic trail loop · Allow 2 hours',
    when: '2026-11-21T14:30',
    pushCount: 1,
    outcome: 'planned',
    image: trailImage,
    reelUrl: 'https://www.instagram.com/',
    savedAt: '2026-11-11T20:10',
  },
]

export const seedNow = '2026-11-15T07:00'

// A plan's picture is its own screenshot thumbnail (a data: URL) or a seed plan's photo.
// Plans saved before thumbnails existed carry a stock photo instead; show the link icon.
export const seedImages = new Set([museumImage, trailImage])

export const migratePlans = (plans: Plan[]) =>
  plans.map((plan) =>
    !plan.image || plan.image.startsWith('data:image/') || seedImages.has(plan.image)
      ? plan
      : { ...plan, image: '' },
  )

export const parseLocal = (value: string) => new Date(`${value}:00`)

export const formatTime = (value: string | Date) =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(
    typeof value === 'string' ? parseLocal(value) : value,
  )

export const formatDay = (value: string | Date) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(
    typeof value === 'string' ? parseLocal(value) : value,
  )

// "Sat, Nov 21, 4 PM" / "Tue, Nov 17, 11:30 AM"
export const formatPlanTime = formatPlanDateTime

// What the "When?" screen saves: a time from the free-time engine, or none (Someday).
export type WhenChoice = { when: string | null; freeUntil?: string }

export const savedPlaceholderTitle = placeholderTitle

export const planMeta = (plan: Plan) =>
  [plan.type, plan.area].filter(Boolean).join(' · ') ||
  `Reel from ${describeReelLink(plan.reelUrl).host}`

export const reelHref = (plan: Plan) => parseReelLink(plan.reelUrl) ?? undefined

export const otherPlans = (plans: Plan[], id: string) => plans.filter((plan) => plan.id !== id)

// "2 PM" you're free until on the plan's day: the end of the free window it was saved
// into, otherwise the next commitment that day. Null when unknown or there's no time.
export function planFreeUntil(plan: Plan, commitments: Commitment[]) {
  if (!plan.when) return null
  const time = plan.when.slice(11, 16)
  const date = datePart(plan.when)
  const next =
    plan.freeUntil ??
    commitments
      .filter((item) => appliesOn(item, date) && item.start > time)
      .map((item) => item.start)
      .sort()[0]
  return next && next > time ? formatShortTime(next) : null
}

// "today", "yesterday", "Sunday" or "on Nov 2", relative to the demo clock.
export function savedDayLabel(savedAt: string, now: string) {
  const startOfDay = (value: string) => parseLocal(`${value.slice(0, 10)}T00:00`).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(savedAt)) / (24 * 60 * 60 * 1000))
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  const date = parseLocal(savedAt)
  if (days > 1 && days < 7)
    return new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(date)
  return `on ${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date)}`
}

// "3:30 PM": when Gonna will check in for a plan, `lead` minutes before it (Settings), or
// null if that moment has passed or check-ins are off.
export function checkInTime(when: string, now: string, lead: CheckInLead) {
  if (lead === null) return null
  const checkIn = addMinutes(when, -lead)
  return checkIn >= now ? formatShortTime(checkIn.slice(11, 16)) : null
}

// The planned plan whose check-in window (the `lead` minutes before it) contains `now`;
// none when check-ins are off.
export function findDuePlan(plans: Plan[], now: string, lead: CheckInLead) {
  if (lead === null) return undefined
  const windowEnd = addMinutes(now, lead)
  return plans
    .filter(
      (plan): plan is Plan & { when: string } =>
        plan.outcome === 'planned' && !!plan.when && plan.when >= now && plan.when <= windowEnd,
    )
    .sort((a, b) => a.when.localeCompare(b.when))[0]
}

export const partOfDay = (when: string) => {
  const minutes = minutesOf(when.slice(11, 16))
  return minutes < 12 * 60 ? 'morning' : minutes < 17 * 60 ? 'afternoon' : 'evening'
}

// "the plan from that reel" until it has a real name.
export const planName = (plan: Plan) =>
  plan.title === savedPlaceholderTitle ? 'the plan from that reel' : plan.title

// "Next week": the first free window that fits the plan, at least 7 days after its time or
// now, whichever is later (so a plan that already passed doesn't land in the past again).
export function nextWeekWhen({
  plan,
  plans,
  commitments,
  now,
}: {
  plan: Plan
  plans: Plan[]
  commitments: Commitment[]
  now: string
}): { when: string; freeUntil?: string } {
  const week = 7 * 24 * 60
  const next = nextWeekTime({
    now,
    commitments,
    plans: otherPlans(plans, plan.id),
    when: plan.when,
    type: plan.type,
    hours: parseOpenHours(plan.hours),
  })
  let when = next?.when
  if (!when) {
    // Nothing fits in the two weeks after that: same time, a week (or more) later.
    const base = plan.when && plan.when > now ? plan.when : now
    const earliest = addMinutes(base, week)
    when = plan.when ?? earliest
    while (when < earliest) when = addMinutes(when, week)
  }
  return { when, freeUntil: next?.freeUntil }
}

// A new id: the time plus a short random part, so two saves in the same millisecond (or a
// frozen clock in tests) never share one.
export const newId = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
