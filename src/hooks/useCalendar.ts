import { useMode } from '@/hooks/useMode'
import { useSettings } from '@/hooks/useSettings'
import { buildIcs, calendarTitle, icsFileName } from '@/lib/ics'
import { type Plan } from '@/lib/plans'

// Real mode's "Add to calendar": one tap hands the phone a .ics file for the plan (the
// calendar then reminds at the check-in time from Settings, or not at all if it's off). Nothing reaches the calendar without that tap.
// The demo has no calendar: its dates are in the past and its data stays separate.
export function useCalendar({
  updatePlan,
  say,
}: {
  updatePlan: (id: string, changes: Partial<Plan>) => void
  say: (message: string) => void
}) {
  const { mode } = useMode()
  const { settings } = useSettings()

  const addToCalendar = (plan: Plan) => {
    if (!plan.when) return
    // The plan's link uses this address: plans stay on the device and browser they were
    // saved on, so a link to another address wouldn't find it.
    const ics = buildIcs(
      { ...plan, when: plan.when },
      window.location.origin,
      new Date(),
      settings.checkInLead,
    )
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = icsFileName(calendarTitle(plan))
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    updatePlan(plan.id, {
      calendarAddedFor: plan.when,
      calendarAddedSequence: plan.calendarSequence ?? 0,
    })
    say('Calendar file ready.')
  }

  // "Not now" on Home's offer to update a moved or renamed plan's event.
  const dismissCalendarUpdate = (plan: Plan) =>
    plan.when &&
    updatePlan(plan.id, {
      calendarDismissedFor: plan.when,
      calendarDismissedSequence: plan.calendarSequence ?? 0,
    })

  return { calendarOn: mode === 'real', addToCalendar, dismissCalendarUpdate }
}
