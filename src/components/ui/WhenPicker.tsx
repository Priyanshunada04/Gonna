import { type Suggestion } from '@/lib/free-time'
import { formatPlanTime } from '@/lib/plans'

export type WhenKey = number | 'weekend' | 'someday'

// The three best free times (from the free-time engine), plus "This weekend" and "Someday".
// The line underneath spells out what the selected choice means.
export function WhenPicker({
  suggestions,
  weekend,
  selected,
  onSelect,
}: {
  suggestions: Suggestion[]
  weekend: Suggestion | null
  selected: WhenKey
  onSelect: (key: WhenKey) => void
}) {
  const chosen =
    selected === 'weekend' ? weekend : typeof selected === 'number' ? suggestions[selected] : null
  return (
    <>
      {suggestions.length > 0 ? (
        <div className="suggestions">
          {suggestions.map((suggestion, index) => (
            <button
              key={suggestion.when}
              className={`suggestion-chip ${selected === index ? 'selected' : ''}`}
              aria-pressed={selected === index}
              onClick={() => onSelect(index)}
            >
              <b>{suggestion.label}</b>
              <small>{suggestion.reason}</small>
            </button>
          ))}
        </div>
      ) : (
        <p className="empty-note">No 90-minute gaps in the next 2 weeks.</p>
      )}
      <div className="secondary-chips">
        {weekend && (
          <button
            className={selected === 'weekend' ? 'active' : ''}
            aria-pressed={selected === 'weekend'}
            onClick={() => onSelect('weekend')}
          >
            This weekend
          </button>
        )}
        <button
          className={selected === 'someday' ? 'active' : ''}
          aria-pressed={selected === 'someday'}
          onClick={() => onSelect('someday')}
        >
          Someday
        </button>
      </div>
      <p className="when-hint" aria-live="polite">
        {chosen
          ? `${formatPlanTime(chosen.when)} · ${chosen.reason}`
          : 'No date, so no check-ins. It waits under Someday on Home.'}
      </p>
    </>
  )
}
