import { useEffect, useRef, useState } from 'react'
import { Icon } from '@/components/ui/Icon'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { formatPlanTime } from '@/lib/plans'
import { useClock } from '@/hooks/useClock'

// Demo mode only: the demo clock pill (and its sheet), a "Demo" label and "Exit demo".
export function DemoClock({
  setNow,
  onReset,
  onExit,
}: {
  setNow: (value: string) => void
  onReset: () => void
  onExit: () => void
}) {
  const { now } = useClock()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(now)
  const pill = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => setDraft(now), [now])
  // Focus moves into the sheet when it opens and back to the pill when it closes; Escape
  // closes it.
  const close = () => {
    setOpen(false)
    pill.current?.focus()
  }
  useEffect(() => {
    if (open) sheet.current?.querySelector('input')?.focus()
  }, [open])

  return (
    <>
      <div className="demo-controls">
        <button
          ref={pill}
          className="demo-clock"
          onClick={() => setOpen(true)}
          aria-label={`Demo clock: ${formatPlanTime(now)}. Change`}
        >
          <Icon name="clock" size={16} /> {formatPlanTime(now)}
        </button>
        <button className="demo-exit" onClick={onExit} aria-label="Exit demo">
          <span className="demo-tag">Demo</span>
          Exit
        </button>
      </div>
      {open && (
        <div className="clock-backdrop" role="presentation" onClick={close}>
          <section
            ref={sheet}
            className="clock-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="clock-title"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.key === 'Escape' && close()}
          >
            <div className="clock-sheet-head">
              <div>
                <span className="step-label">DEMO CLOCK</span>
                <h2 id="clock-title">Choose “now”</h2>
              </div>
              <button className="close-btn" onClick={close} aria-label="Close demo clock">
                Close
              </button>
            </div>
            <p>Every date, greeting, notification, and plan uses this time.</p>
            <label>
              Day and time
              <input
                type="datetime-local"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <PrimaryButton
              onClick={() => {
                if (draft) setNow(draft)
                close()
              }}
            >
              Set demo time
            </PrimaryButton>
            <button
              className="text-link reset-demo"
              onClick={() => {
                onReset()
                close()
              }}
            >
              Reset demo
            </button>
          </section>
        </div>
      )}
    </>
  )
}
