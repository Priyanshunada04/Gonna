// Plan outcomes: when to ask "Did you make it?" and "Still want this?", and this month's
// numbers on Home. Pure and dependency-free (unit-tested in outcomes.test.ts).

import { datePart, minutesOf } from './free-time.ts'

export type OutcomePlan = {
  when: string | null
  outcome: string // 'planned' until an outcome is recorded
  pushCount: number
  // pushCount when "Keep" was last tapped on "Still want this?".
  keptAtPush?: number
  // Demo-clock time the outcome was recorded.
  resolvedAt?: string
}

// "Did you make it?" comes at 8 PM on the plan's day.
export const checkInMinutes = 20 * 60
// "Still want this?" comes once a plan has been pushed this many times.
export const stillWantPushes = 3

// The plan to ask "Did you make it?" about: planned for today, with no outcome yet, and
// it's 8 PM or later (and past the plan's own time, for a later plan). Soonest first.
export function findCheckInPlan<P extends OutcomePlan>(plans: P[], now: string) {
  if (minutesOf(now.slice(11, 16)) < checkInMinutes) return undefined
  return plans
    .filter(
      (plan): plan is P & { when: string } =>
        plan.outcome === 'planned' &&
        !!plan.when &&
        datePart(plan.when) === datePart(now) &&
        plan.when <= now,
    )
    .sort((a, b) => a.when.localeCompare(b.when))[0]
}

// Whether the moment card asks "Still want this?" instead: pushed 3 or more times, and
// pushed again since the last "Keep".
export const asksStillWant = (plan: OutcomePlan) =>
  plan.outcome === 'planned' &&
  plan.pushCount >= stillWantPushes &&
  plan.pushCount > (plan.keptAtPush ?? 0)

// This month's real outcomes (by the demo clock's month): every recorded outcome counts as
// resolved; `went` is Yes / Going; `cleared` is let go (Let it go, Not anymore).
export function monthStats(plans: OutcomePlan[], now: string) {
  const month = now.slice(0, 7)
  const resolved = plans.filter(
    (plan) => plan.outcome !== 'planned' && plan.resolvedAt?.slice(0, 7) === month,
  )
  return {
    resolved: resolved.length,
    went: resolved.filter((plan) => plan.outcome === 'went').length,
    cleared: resolved.filter((plan) => plan.outcome === 'released').length,
  }
}
