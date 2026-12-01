import { Header } from '@/components/ui/Header'
import { PlanPicture } from '@/components/ui/PlanPicture'
import { StatusBar } from '@/components/ui/StatusBar'
import { parseLocal, type Plan, savedPlaceholderTitle } from '@/lib/plans'

// "Still want this?": on the moment card once a plan has been pushed 3 times (asksStillWant).
// Keep and Let it go carry equal weight.
export function StillWantScreen({
  now,
  plan,
  cleared,
  onKeep,
  onLetGo,
  onLater,
  onWeek,
}: {
  now: string
  plan: Plan
  cleared: number // plans let go this month
  onKeep: () => void
  onLetGo: () => void
  // "Decide later": back Home, nothing recorded.
  onLater: () => void
  onWeek: () => void
}) {
  const since = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(
    parseLocal(plan.savedAt),
  )
  const name = plan.title === savedPlaceholderTitle ? 'This reel' : plan.title
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onWeek={onWeek} />
      <main className="content centered-content still-content">
        <PlanPicture plan={plan} className="still-photo" label={`Moved ${plan.pushCount} times`} />
        <div className="checkin-copy">
          <span className="step-label">A SMALL RESET</span>
          <h1>You’ve moved this {plan.pushCount} times. Still want it?</h1>
          <p>
            {name} has been waiting in your plans since {since}.
          </p>
        </div>
        <div className="equal-actions">
          <button className="outline-btn" onClick={onKeep}>
            Keep
          </button>
          <button className="outline-btn" onClick={onLetGo}>
            Let it go
          </button>
        </div>
        <button className="text-link" onClick={onLater}>
          Decide later
        </button>
        <div className="gentle-note">
          Letting go is fine.
          {cleared > 0 && (
            <>
              {' '}
              <b>
                {cleared} {cleared === 1 ? 'plan' : 'plans'} cleared this month.
              </b>
            </>
          )}
        </div>
      </main>
    </div>
  )
}

// ---------- My week
