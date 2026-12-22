// Real-time follow-through: which plan Home shows as a banner, and which plan to ask
// "Did you make it?" about when the app is open (or opened later). Pure; unit-tested in
// check-ins.test.ts. The demo keeps its own triggers (findDuePlan, findCheckInPlan).

import { addMinutes, datePart } from './free-time.ts'
import { defaultSettings } from './settings.ts'

// The banner shows from the check-in (Settings; 30 minutes before, unless changed) until 30
// minutes after the plan starts.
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

// The plan whose banner Home shows: planned, not dismissed at this time, from `lead`
// minutes before its start until 30 minutes after. The soonest one if several; none when
// check-ins are off.
export function findBannerPlan<P extends CheckInPlan>(
  plans: P[],
  now: string,
  lead: number | null = defaultSettings.checkInLead,
) {
  if (lead === null) return undefined
  return plans
    .filter(
      (plan): plan is Timed<P> =>
        plan.outcome === 'planned' &&
        !!plan.when &&
        plan.bannerDismissedFor !== plan.when &&
        addMinutes(plan.when, -lead) <= now &&
        now < addMinutes(plan.when, bannerTrailMinutes),
    )
    .sort((a, b) => a.when.localeCompare(b.when))[0]
}

// When "Did you make it?" is due for a plan: the evening check-in time
// (Settings; 8 PM unless changed) on its day, or its own time if later.
export function checkInDue(when: string, eveningHour = defaultSettings.eveningHour) {
  const evening = `${datePart(when)}T${String(eveningHour).padStart(2, '0')}:00`
  return when > evening ? when : evening
}

// The plan to ask "Did you make it?" about now: planned, never asked, its check-in due, and
// planned within the last 7 days. Oldest first, so missed evenings come up in order.
export function findCatchUpCheckIn<P extends CheckInPlan>(
  plans: P[],
  now: string,
  eveningHour = defaultSettings.eveningHour,
) {
  const oldest = addMinutes(now, -catchUpDays * 24 * 60)
  return plans
    .filter(
      (plan): plan is Timed<P> =>
        plan.outcome === 'planned' &&
        !!plan.when &&
        !plan.checkInAskedAt &&
        plan.when >= oldest &&
        checkInDue(plan.when, eveningHour) <= now,
    )
    .sort((a, b) => a.when.localeCompare(b.when))[0]
}

// Minutes from `now` until the plan starts (negative once it has started).
export const minutesUntil = (when: string, now: string) =>
  Math.round((Date.parse(`${when}:00Z`) - Date.parse(`${now}:00Z`)) / 60_000)
