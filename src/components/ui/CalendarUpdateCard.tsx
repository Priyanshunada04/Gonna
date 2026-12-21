import { CalendarButton } from '@/components/ui/CalendarButton'
import { calendarChange } from '@/lib/calendar'
import { formatPlanTime, type Plan, planLabel } from '@/lib/plans'

// Real mode, on Home: a plan that was added to the calendar has moved or got a new name
// since. Offers a new calendar file (same UID, higher SEQUENCE), and says plainly that the
// old event stays until deleted in apps that don't update it.
export function CalendarUpdateCard({
  plan,
  onAdd,
  onDismiss,
}: {
  plan: Plan & { when: string }
  onAdd: () => void
  onDismiss: () => void
}) {
  const moved = calendarChange(plan) !== 'renamed'
  return (
    <section className="calendar-update" aria-labelledby="calendar-update-title">
      <h2 id="calendar-update-title">
        {moved
          ? `${planLabel(plan)} moved to ${formatPlanTime(plan.when)}`
          : `${planLabel(plan)} has a new name`}
      </h2>
      <p>{`If your calendar still shows the old ${moved ? 'time' : 'name'}, delete that one.`}</p>
      <div className="calendar-update-actions">
        <CalendarButton onClick={onAdd}>
          {moved ? 'Add the new time' : 'Update the calendar event'}
        </CalendarButton>
        <button type="button" className="text-link" onClick={onDismiss}>
          Not now
        </button>
      </div>
    </section>
  )
}
