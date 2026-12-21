import { useState } from 'react'
import { ConfirmSheet } from '@/components/ui/ConfirmSheet'
import { Header } from '@/components/ui/Header'
import { StatusBar } from '@/components/ui/StatusBar'
import { formatShortTime } from '@/lib/free-time'
import { useMode } from '@/hooks/useMode'
import { useSettings } from '@/hooks/useSettings'
import { type CheckInLead, checkInLeads, eveningHours } from '@/lib/settings'

const leadLabel = (lead: CheckInLead) => (lead === null ? 'Off' : `${lead} min`)

// Global controls, from Home's gear: check-in timing, the evening check-in, AI reading of
// screenshots, and the data controls (real: try the demo, delete everything; demo: reset).
export function SettingsScreen({
  onBack,
  onWeek,
  onTryDemo,
  onDeleteAll,
  onResetDemo,
  onPrivacy,
}: {
  onBack: () => void
  onWeek: () => void
  // Real mode only.
  onTryDemo?: () => void
  onDeleteAll?: () => void
  // Demo mode only.
  onResetDemo?: () => void
  onPrivacy: () => void
}) {
  const { mode } = useMode()
  const { settings, changeSettings } = useSettings()
  const [confirmingDelete, setConfirmingDelete] = useState(false)
  const lead = settings.checkInLead
  const calendar =
    mode === 'real' ? ' Calendar events you add from now on remind you then too.' : ''
  return (
    <div className="screen">
      <StatusBar />
      <Header onBack={onBack} onWeek={onWeek} />
      <main className="content settings-content">
        <h1>Settings</h1>
        <fieldset className="settings-group">
          <legend>Check in before a plan</legend>
          <div className="segmented">
            {checkInLeads.map((choice) => (
              <label key={leadLabel(choice)} className={choice === lead ? 'is-selected' : ''}>
                <input
                  type="radio"
                  name="check-in-lead"
                  checked={choice === lead}
                  onChange={() => changeSettings({ checkInLead: choice })}
                />
                {leadLabel(choice)}
              </label>
            ))}
          </div>
          <p className="field-help">
            {lead === null
              ? `No check-in before plans.${mode === 'real' ? ' Calendar events you add from now on have no alarm.' : ''}`
              : `Gonna brings a plan back ${lead} minutes before it starts.${calendar}`}
          </p>
        </fieldset>
        <div className="settings-group">
          <label className="settings-label" htmlFor="evening-hour">
            Evening check-in
          </label>
          <select
            id="evening-hour"
            className="settings-select"
            value={settings.eveningHour}
            onChange={(event) => changeSettings({ eveningHour: Number(event.target.value) })}
          >
            {eveningHours.map((hour) => (
              <option key={hour} value={hour}>
                {formatShortTime(hour * 60)}
              </option>
            ))}
          </select>
          <p className="field-help">When Gonna asks “Did you make it?” on a plan’s day.</p>
        </div>
        <div className="settings-group">
          <label className="settings-switch">
            <span className="settings-label">AI reading of screenshots</span>
            <input
              type="checkbox"
              role="switch"
              checked={settings.readScreenshots}
              onChange={(event) => changeSettings({ readScreenshots: event.target.checked })}
            />
          </label>
          <p className="field-help">
            {settings.readScreenshots
              ? 'On: when you add a screenshot, the AI reads the name, area, hours and cost for you to check.'
              : 'Off: you type the details yourself, and no screenshot is sent.'}
          </p>
        </div>
        <div className="settings-group">
          <button type="button" className="outline-btn" onClick={onPrivacy}>
            Privacy
          </button>
          <p className="field-help">What goes to the AI, what’s kept, and where.</p>
        </div>
        {onTryDemo && (
          <div className="settings-group">
            <button type="button" className="outline-btn" onClick={onTryDemo}>
              Try the demo
            </button>
            <p className="field-help">
              Sample plans and a demo clock. Your own plans stay as they are.
            </p>
          </div>
        )}
        {onDeleteAll && (
          <div className="settings-group">
            <button
              type="button"
              className="outline-btn danger"
              onClick={() => setConfirmingDelete(true)}
            >
              Delete all my data
            </button>
            <p className="field-help">Every plan, your week and these settings, from this phone.</p>
          </div>
        )}
        {onResetDemo && (
          <div className="settings-group">
            <button type="button" className="outline-btn danger" onClick={onResetDemo}>
              Reset demo data
            </button>
            <p className="field-help">
              The sample plans, week and clock, as they were at the start.
            </p>
          </div>
        )}
      </main>
      {confirmingDelete && onDeleteAll && (
        <ConfirmSheet
          title="Delete all my data?"
          confirmLabel="Delete everything"
          cancelLabel="Keep my data"
          onConfirm={onDeleteAll}
          onCancel={() => setConfirmingDelete(false)}
        >
          <p>
            This deletes every plan, your week and your settings from this phone. It can’t be
            undone.
          </p>
          <p>Events you added to your calendar stay there.</p>
        </ConfirmSheet>
      )}
    </div>
  )
}
