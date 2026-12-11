// Real mode's "Add to calendar" state on a plan: which time was last added to the phone's
// calendar, how many times the plan has moved (the event's SEQUENCE), and whether Home
// should offer the new time after a move. Pure; unit-tested in calendar.test.ts. The .ics
// file itself is built in ics.ts.

export type CalendarState = {
  when: string | null
  outcome: string
  // The plan time last added to the calendar (only ever set by a tap).
  calendarAddedFor?: string
  // How many times the plan has moved; the calendar event's SEQUENCE.
  calendarSequence?: number
  // The time whose "Add the new time" offer got "Not now".
  calendarDismissedFor?: string
}

// Applies changes to a plan; a change of time counts as a move (SEQUENCE + 1).
export function applyPlanChanges<P extends CalendarState>(plan: P, changes: Partial<P>): P {
  const next = { ...plan, ...changes }
  if ('when' in changes && changes.when !== plan.when)
    next.calendarSequence = (plan.calendarSequence ?? 0) + 1
  return next
}

// The calendar has an older time for this plan: it was added, then the plan moved.
export const calendarOutOfDate = (plan: CalendarState) =>
  !!plan.when && !!plan.calendarAddedFor && plan.calendarAddedFor !== plan.when

// The plan Home offers "Add the new time" for: planned, still ahead, its calendar event
// out of date, and the offer not dismissed for this time. The soonest one if several.
export function findCalendarUpdate<P extends CalendarState & { when: string | null }>(
  plans: P[],
  now: string,
) {
  return plans
    .filter(
      (plan): plan is P & { when: string } =>
        plan.outcome === 'planned' &&
        calendarOutOfDate(plan) &&
        plan.calendarDismissedFor !== plan.when &&
        plan.when! > now,
    )
    .sort((a, b) => a.when.localeCompare(b.when))[0]
}
