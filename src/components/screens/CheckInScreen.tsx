import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { PlanPicture } from '@/components/ui/PlanPicture'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { useClock } from '@/hooks/useClock'
import { datePart } from '@/lib/free-time'
import { parseLocal, partOfDay, type Plan, planName } from '@/lib/plans'

// "Did you make it?": at 8 PM on a plan's day when no outcome was recorded (demo:
// findCheckInPlan), or at the next open for a missed evening (real mode: findCatchUpCheckIn).
export function CheckInScreen({
  plan,
  onAnswer,
  onLater,
  onWeek,
}: {
  plan: Plan & { when: string }
  onAnswer: (outcome: 'went' | 'not-this-time') => void
  // "Not now": back Home, nothing recorded.
  onLater: () => void
  onWeek: () => void
}) {
  const { now } = useClock()
  // "this morning" on the plan's day; "Tuesday morning" when catching up on a missed evening.
  const day =
    datePart(plan.when) === datePart(now)
      ? 'this'
      : new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(parseLocal(plan.when))
  return (
    <div className="screen">
      <StatusBar />
      <Header onWeek={onWeek} />
      <main className="content centered-content">
        <PlanPicture
          plan={plan}
          className="checkin-image"
          label={
            <>
              <Icon name="check" size={16} /> {`Planned for ${day} ${partOfDay(plan.when)}`}
            </>
          }
        />
        <div className="checkin-copy">
          <span className="step-label">QUICK CHECK-IN</span>
          <h1>Did you make it to {planName(plan)}?</h1>
          <p>No guilt either way. This helps Gonna know what to bring back.</p>
        </div>
        <div className="choice-stack">
          <PrimaryButton onClick={() => onAnswer('went')}>Yes</PrimaryButton>
          <button className="outline-btn" onClick={() => onAnswer('not-this-time')}>
            Not this time
          </button>
          <button className="text-link" onClick={onLater}>
            Not now
          </button>
        </div>
      </main>
    </div>
  )
}
