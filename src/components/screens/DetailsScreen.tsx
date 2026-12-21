import { useState } from 'react'
import { CalendarButton } from '@/components/ui/CalendarButton'
import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { PlanConfirmation } from '@/components/ui/PlanConfirmation'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { type Plan } from '@/lib/plans'
import { useSettings } from '@/hooks/useSettings'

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
  // AI reading off (Settings): the details form, typed.
  onTypeDetails: () => void
  onName: (name: string) => void
  onSkip: () => void
  onWeek: () => void
  // Real mode, for a plan with a time.
  onAddToCalendar?: () => void
}) {
  const { settings } = useSettings()
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  return (
    <div className="screen">
      <StatusBar />
      <Header onWeek={onWeek} />
      <main className="content details-content">
        <PlanConfirmation lead="Saved for" when={plan.when} />
        {onAddToCalendar && plan.when && <CalendarButton onClick={onAddToCalendar} />}
        <div>
          <span className="step-label">OPTIONAL</span>
          <h1>
            {settings.readScreenshots
              ? 'Want Gonna to fill in the details?'
              : 'Want to add the details?'}
          </h1>
          <p className="intro">The plan works without them. Details make the reminder richer.</p>
        </div>
        <div className="detail-options">
          {settings.readScreenshots ? (
            <button className="detail-option" onClick={onScreenshot}>
              <span className="detail-option-icon">
                <Icon name="camera" />
              </span>
              <span className="detail-option-copy">
                <b>Add a screenshot</b>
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
          {naming ? (
            <form
              className="name-form"
              onSubmit={(event) => {
                event.preventDefault()
                if (name.trim()) onName(name.trim())
              }}
            >
              <label>
                Name it in a few words
                {/* A plan label, not a person's name: keep iOS from offering contacts. */}
                <input
                  autoFocus
                  type="text"
                  id="plan-label"
                  name="plan-label"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="sentences"
                  enterKeyHint="done"
                  maxLength={60}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Taco spot in the Mission"
                />
              </label>
              <PrimaryButton disabled={!name.trim()}>Save name</PrimaryButton>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setNaming(false)
                  setName('')
                }}
              >
                Cancel
              </button>
            </form>
          ) : (
            <button className="detail-option" onClick={() => setNaming(true)}>
              <span className="detail-option-icon">
                <Icon name="edit" />
              </span>
              <span className="detail-option-copy">
                <b>Name it in a few words</b>
                <small>So you know what it is when it comes back.</small>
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
