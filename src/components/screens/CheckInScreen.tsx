import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { PlanPicture } from '@/components/ui/PlanPicture'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { partOfDay, type Plan, planName } from '@/lib/plans'

// "Did you make it?": at 8 PM on a plan's day when no outcome was recorded (findCheckInPlan).
export function CheckInScreen({
  now,
  plan,
  onAnswer,
  onLater,
  onWeek,
}: {
  now: string
  plan: Plan & { when: string }
  onAnswer: (outcome: 'went' | 'not-this-time') => void
  // "Not now": back Home, nothing recorded.
  onLater: () => void
  onWeek: () => void
}) {
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onWeek={onWeek} />
      <main className="content centered-content">
        <PlanPicture
          plan={plan}
          className="checkin-image"
          label={
            <>
              <Icon name="check" size={16} /> Planned for this {partOfDay(plan.when)}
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
