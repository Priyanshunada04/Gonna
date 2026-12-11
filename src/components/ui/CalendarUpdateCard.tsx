import { CalendarButton } from '@/components/ui/CalendarButton'
import { formatPlanTime, type Plan } from '@/lib/plans'

// Real mode, on Home: a plan that was added to the calendar has moved since. Offers the new
// time as a new calendar file, and says plainly that the old event stays until deleted.
export function CalendarUpdateCard({
  plan,
  onAdd,
  onDismiss,
}: {
  plan: Plan & { when: string }
  onAdd: () => void
  onDismiss: () => void
}) {
  return (
    <section className="calendar-update" aria-labelledby="calendar-update-title">
      <h2 id="calendar-update-title">
        {plan.title} moved to {formatPlanTime(plan.when)}
      </h2>
      <p>
        Your calendar still has the old time. Delete the old event by hand: a downloaded file can’t
        change it.
      </p>
      <div className="calendar-update-actions">
        <CalendarButton onClick={onAdd}>Add the new time</CalendarButton>
        <button type="button" className="text-link" onClick={onDismiss}>
          Not now
        </button>
      </div>
    </section>
  )
}
