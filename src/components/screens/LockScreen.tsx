import { Icon } from '@/components/ui/Icon'
import { StatusBar } from '@/components/ui/StatusBar'
import {
  type Commitment,
  formatDay,
  formatTime,
  partOfDay,
  type Plan,
  planFreeUntil,
  planLabel,
  savedDayLabel,
  type View,
} from '@/lib/plans'
import { useClock } from '@/hooks/useClock'

export function LockScreen({
  plan,
  commitments,
  navigate,
}: {
  plan: Plan
  commitments: Commitment[]
  navigate: (view: View) => void
}) {
  const { now } = useClock()
  const freeUntil = planFreeUntil(plan, commitments)
  // Only the parts that are known: "You saved this today · Mission · you're free until 7:00 PM"
  const body = [
    `You saved this ${savedDayLabel(plan.savedAt, now)}`,
    plan.area,
    freeUntil && `you’re free until ${freeUntil}`,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <div className="screen lock-screen">
      <div className="lock-wallpaper" />
      <StatusBar dark />
      <main className="lock-content">
        <div className="lock-icon" aria-hidden="true">
          <Icon name="clock" size={22} />
        </div>
        <div className="lock-time">{formatTime(now)}</div>
        <div className="lock-date">{formatDay(now)}</div>
        <button className="notification" onClick={() => navigate('moment')}>
          <div className="notification-head">
            <div className="notification-app">
              <span className="app-mark">g</span>
              <b>GONNA</b>
            </div>
            <span>now</span>
          </div>
          <h2>
            {planLabel(plan)}
            {plan.when && ` this ${partOfDay(plan.when)}`}?
          </h2>
          <p>{body}</p>
        </button>
        <div className="lock-hint">Tap the notification to open your plan</div>
        <button type="button" className="text-link on-dark" onClick={() => navigate('home')}>
          Not now
        </button>
      </main>
      <div className="lock-actions" aria-hidden="true">
        <span />
      </div>
    </div>
  )
}
