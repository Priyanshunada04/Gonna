import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'

// The first open in real mode: what Gonna does, then set up a week or try the demo.
export function FirstRunScreen({
  onSetUpWeek,
  onTryDemo,
}: {
  onSetUpWeek: () => void
  onTryDemo: () => void
}) {
  return (
    <div className="screen">
      <StatusBar />
      <main className="content first-run-content">
        <div className="wordmark first-run-mark">
          gonna<span>.</span>
        </div>
        <h1>Save the plan, not just the reel.</h1>
        <p className="intro">
          When you save a reel you mean to act on, Gonna asks when, suggests a time that fits your
          week, and brings the plan back right before it.
        </p>
        <div className="first-run-actions">
          <PrimaryButton onClick={onSetUpWeek} icon="calendar">
            Set up my week
          </PrimaryButton>
          <button className="outline-btn" onClick={onTryDemo}>
            Try the demo
          </button>
        </div>
      </main>
    </div>
  )
}
