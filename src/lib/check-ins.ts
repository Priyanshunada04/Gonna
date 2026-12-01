// Real-time follow-through: which plan Home shows as a banner, and which plan to ask
// "Did you make it?" about when the app is open (or opened later). Pure; unit-tested in
// check-ins.test.ts. The demo keeps its own triggers (findDuePlan, findCheckInPlan).

import { addMinutes, datePart } from './free-time.ts'
import { checkInMinutes } from './outcomes.ts'

// The banner shows from 30 minutes before a plan until 30 minutes after it starts.
export const bannerLeadMinutes = 30
export const bannerTrailMinutes = 30
// "Did you make it?" catches up on missed evenings only for plans from the last 7 days.
// Older unanswered plans stay on Home without a question.
export const catchUpDays = 7

export type CheckInPlan = {
  id: string
  when: string | null
  outcome: string // 'planned' until an outcome is recorded
  // When "Did you make it?" was shown for it; it's asked once.
  checkInAskedAt?: string
  // The plan's `when` at the time its banner got "Not now"; a moved plan shows it again.
  bannerDismissedFor?: string
}

type Timed<P> = P & { when: string }

// The plan whose banner Home shows: planned, not dismissed at this time, from 30 minutes
// before its start until 30 minutes after. The soonest one if several.
export function findBannerPlan<P extends CheckInPlan>(plans: P[], now: string) {
  return plans
    .filter(
      (plan): plan is Timed<P> =>
        plan.outcome === 'planned' &&
        !!plan.when &&
        plan.bannerDismissedFor !== plan.when &&
        addMinutes(plan.when, -bannerLeadMinutes) <= now &&
        now < addMinutes(plan.when, bannerTrailMinutes),
    )
    .sort((a, b) => a.when.localeCompare(b.when))[0]
}

// When "Did you make it?" is due for a plan: 8 PM on its day, or its own time if later.
export function checkInDue(when: string) {
  const eightPm = `${datePart(when)}T${String(checkInMinutes / 60).padStart(2, '0')}:00`
  return when > eightPm ? when : eightPm
}

// The plan to ask "Did you make it?" about now: planned, never asked, its check-in due, and
// planned within the last 7 days. Oldest first, so missed evenings come up in order.
export function findCatchUpCheckIn<P extends CheckInPlan>(plans: P[], now: string) {
  const oldest = addMinutes(now, -catchUpDays * 24 * 60)
  return plans
    .filter(
      (plan): plan is Timed<P> =>
        plan.outcome === 'planned' &&
        !!plan.when &&
        !plan.checkInAskedAt &&
        plan.when >= oldest &&
        checkInDue(plan.when) <= now,
    )
    .sort((a, b) => a.when.localeCompare(b.when))[0]
}

// Minutes from `now` until the plan starts (negative once it has started).
export const minutesUntil = (when: string, now: string) =>
  Math.round((Date.parse(`${when}:00Z`) - Date.parse(`${now}:00Z`)) / 60_000)
