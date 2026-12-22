import { Icon } from '@/components/ui/Icon'
import { checkInTime, formatPlanTime } from '@/lib/plans'
import { useClock } from '@/hooks/useClock'
import { useSettings } from '@/hooks/useSettings'

// "Saved for Sat, Nov 21, 4 PM. I'll check in at 3:30 PM." (check-in left out once it's
// passed, or when check-ins are off in Settings). A Someday plan has no time and no check-in.
export function PlanConfirmation({ lead, when }: { lead: string; when: string | null }) {
  const { now } = useClock()
  const { settings } = useSettings()
  const checkIn = when && checkInTime(when, now, settings.checkInLead)
  return (
    <div className="saved-note" role="status">
      <span>
        <Icon name="check" size={15} />
      </span>
      {when ? (
        <p>
          {lead} <b>{formatPlanTime(when)}</b>.{checkIn && ` I’ll check in at ${checkIn}.`}
        </p>
      ) : (
        <p>
          {lead} <b>someday</b>. No date, so no check-ins.
        </p>
      )}
    </div>
  )
}
