import { OnboardingBar } from '@/components/ui/OnboardingBar'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { shortcutAvailable } from '@/lib/shortcut'

// The first open in real mode, step 1 of 3: what Gonna does and what its AI does and doesn't
// do. Then set up a week (step 2), try one save (step 3), or try the demo instead.
export function FirstRunScreen({
  onSetUpWeek,
  onSkip,
  onTryDemo,
  onInstallShortcut,
}: {
  onSetUpWeek: () => void
  onSkip: () => void
  onTryDemo: () => void
  // Shown only once the Shortcut's iCloud link is set (src/lib/shortcut.ts).
  onInstallShortcut?: () => void
}) {
  return (
    <div className="screen">
      <StatusBar />
      <main className="content first-run-content">
        <OnboardingBar step={1} action="Skip setup" onAction={onSkip} />
        <div className="wordmark first-run-mark">
          gonna<span>.</span>
        </div>
        <h1>Save the plan, not just the reel.</h1>
        <p className="intro">
          When you save a reel you mean to act on, Gonna asks when, suggests a time that fits your
          week, and brings the plan back right before it.
        </p>
        <section className="first-run-ai" aria-labelledby="first-run-ai">
          <h2 id="first-run-ai">Where the AI comes in</h2>
          <ul>
            <li>It reads only what you share: a screenshot of a reel, or your week.</li>
            <li>Gonna suggests times that fit. You pick one.</li>
            <li>Nothing is ever scheduled on its own.</li>
          </ul>
        </section>
        <div className="first-run-actions">
          <PrimaryButton onClick={onSetUpWeek} icon="calendar">
            Set up my week
          </PrimaryButton>
          <button className="outline-btn" onClick={onTryDemo}>
            Try the demo
          </button>
          {onInstallShortcut && shortcutAvailable() && (
            <button className="text-link" onClick={onInstallShortcut}>
              Install the iOS Shortcut
            </button>
          )}
        </div>
      </main>
    </div>
  )
}
