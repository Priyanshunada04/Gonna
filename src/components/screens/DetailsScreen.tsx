import { useState } from 'react'
import { CalendarButton } from '@/components/ui/CalendarButton'
import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { PlanConfirmation } from '@/components/ui/PlanConfirmation'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { linkNoun, type Plan } from '@/lib/plans'
import { useSettings } from '@/hooks/useSettings'

// The Saved step, right after "Save the plan": the plan exists, nothing has been read, so it
// asks one quick, skippable "What is it?" (nothing filled in). Or a screenshot Gonna reads
// (reels only, AI reading on), or the details typed in.
export function DetailsScreen({
  plan,
  onScreenshot,
  onTypeDetails,
  onName,
  onSkip,
  onWeek,
  onAddToCalendar,
}: {
  plan: Plan
  onScreenshot: () => void
  // AI reading off (Settings), or a link that isn't a reel: the details form, typed.
  onTypeDetails: () => void
  onName: (name: string) => void
  onSkip: () => void
  onWeek: () => void
  // Real mode, for a plan with a time.
  onAddToCalendar?: () => void
}) {
  const { settings } = useSettings()
  const [name, setName] = useState('')
  const reel = linkNoun(plan) === 'reel'
  const read = reel && settings.readScreenshots
  return (
    <div className="screen">
      <StatusBar />
      <Header onWeek={onWeek} />
      <main className="content details-content">
        <PlanConfirmation lead="Saved for" when={plan.when} />
        {onAddToCalendar && plan.when && <CalendarButton onClick={onAddToCalendar} />}
        <form
          className="name-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim()) onName(name.trim())
          }}
        >
          <span className="step-label">OPTIONAL</span>
          <h1 id="what-is-it">What is it?</h1>
          <p className="intro" id="what-is-it-note">
            {reel
              ? 'A few words, so you know it when it comes back.'
              : 'This isn’t a reel, so Gonna can’t read it. Name it yourself.'}
          </p>
          {/* A plan label, not a person's name: keep iOS from offering contacts. */}
          <input
            type="text"
            id="plan-label"
            name="plan-label"
            aria-labelledby="what-is-it"
            aria-describedby="what-is-it-note"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="sentences"
            enterKeyHint="done"
            maxLength={60}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Taco spot in the Mission"
          />
          <PrimaryButton disabled={!name.trim()}>Save name</PrimaryButton>
        </form>
        <div className="detail-options">
          {read ? (
            <button className="detail-option" onClick={onScreenshot}>
              <span className="detail-option-icon">
                <Icon name="camera" />
              </span>
              <span className="detail-option-copy">
                <b>Add a screenshot instead</b>
                <small>Gonna reads the name, area, hours and cost.</small>
              </span>
              <Icon name="chevron" size={18} />
            </button>
          ) : (
            <button className="detail-option" onClick={onTypeDetails}>
              <span className="detail-option-icon">
                <Icon name="edit" />
              </span>
              <span className="detail-option-copy">
                <b>Type the details</b>
                <small>Name, area, hours and cost.</small>
              </span>
              <Icon name="chevron" size={18} />
            </button>
          )}
        </div>
        <button className="text-link" onClick={onSkip}>
          Skip for now
        </button>
      </main>
    </div>
  )
}
