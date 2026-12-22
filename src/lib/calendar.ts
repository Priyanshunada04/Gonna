// Real mode's "Add to calendar" state on a plan: which time was last added to the phone's
// calendar, how many times the event has changed (its SEQUENCE: a move or a new name), and
// whether Home should offer the update. Pure; unit-tested in calendar.test.ts. The .ics
// file itself is built in ics.ts.

export type CalendarState = {
  when: string | null
  outcome: string
  // The plan time last added to the calendar (only ever set by a tap).
  calendarAddedFor?: string
  // How many times the event has changed (moves and new names); its SEQUENCE.
  calendarSequence?: number
  // The SEQUENCE last added to the calendar (unset for plans added before renames counted).
  calendarAddedSequence?: number
  // The time (and SEQUENCE) whose update offer got "Not now".
  calendarDismissedFor?: string
  calendarDismissedSequence?: number
  // What names the event (calendarTitle): a change to any of them is a new name.
  title?: string
  type?: string
  area?: string
}

const nameKeys = ['title', 'type', 'area'] as const

// Applies changes to a plan; a new time or a new name changes the event (SEQUENCE + 1).
export function applyPlanChanges<P extends CalendarState>(plan: P, changes: Partial<P>): P {
  const next = { ...plan, ...changes }
  const moved = 'when' in changes && changes.when !== plan.when
  const renamed = nameKeys.some(
    (key) => key in changes && (changes[key] ?? '') !== (plan[key] ?? ''),
  )
  if (moved || renamed) next.calendarSequence = (plan.calendarSequence ?? 0) + 1
  return next
}

// How the calendar's copy is out of date: the plan moved since it was added, or (same time)
// got a new name. Undefined when it isn't, or was never added.
export function calendarChange(plan: CalendarState): 'moved' | 'renamed' | undefined {
  if (!plan.when || !plan.calendarAddedFor) return undefined
  if (plan.calendarAddedFor !== plan.when) return 'moved'
  if (
    plan.calendarAddedSequence !== undefined &&
    plan.calendarAddedSequence !== (plan.calendarSequence ?? 0)
  )
    return 'renamed'
  return undefined
}
export const calendarOutOfDate = (plan: CalendarState) => calendarChange(plan) !== undefined

// "Not now" on Home's offer for this time and SEQUENCE (an older "Not now" counts for its time).
const dismissed = (plan: CalendarState) =>
  plan.calendarDismissedFor === plan.when &&
  (plan.calendarDismissedSequence === undefined ||
    plan.calendarDismissedSequence === (plan.calendarSequence ?? 0))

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
        !dismissed(plan) &&
        plan.when! > now,
    )
    .sort((a, b) => a.when.localeCompare(b.when))[0]
}
