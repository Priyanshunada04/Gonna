import { formatShortTime, planMinutes, type Suggestion, type TimeClash } from '@/lib/free-time'
import { Header } from '@/components/ui/Header'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { formatPlanTime, type Plan } from '@/lib/plans'

// "[Name] closes at 12 PM." (or opens at / is best in the morning / needs about 4 hours)
export function clashHeadline(name: string, clash: TimeClash, type?: string) {
  switch (clash.kind) {
    case 'closes':
      return `${name} closes at ${formatShortTime(clash.at)}.`
    case 'opens':
      return `${name} opens at ${formatShortTime(clash.at)}.`
    case 'type':
      return `${name} is best ${clash.phrase}.`
    case 'busy':
      return `${name} needs about ${planMinutes(type) / 60} hours, and that runs into your week.`
  }
}

// Shown after details are added, only when the chosen time clashes with them.
export function RescheduleScreen({
  now,
  plan,
  clash,
  suggestion,
  onMove,
  onKeep,
  onWeek,
}: {
  now: string
  plan: Plan
  clash: TimeClash
  suggestion: Suggestion
  onMove: () => void
  onKeep: () => void
  onWeek: () => void
}) {
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onWeek={onWeek} />
      <main className="content details-content reschedule-content">
        <div>
          <span className="step-label">ONE THING</span>
          <h1>{clashHeadline(plan.title, clash, plan.type)}</h1>
          <h2 className="reschedule-question">Move to {suggestion.label}?</h2>
          <p className="intro">
            {formatPlanTime(suggestion.when)} · {suggestion.reason}. You picked{' '}
            {plan.when ? formatPlanTime(plan.when) : 'no time'}.
          </p>
        </div>
        <div className="choice-stack">
          <PrimaryButton onClick={onMove} icon="check">
            Move
          </PrimaryButton>
          <button className="outline-btn" onClick={onKeep}>
            Keep my time
          </button>
        </div>
      </main>
    </div>
  )
}
