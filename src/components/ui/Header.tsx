import { Icon } from '@/components/ui/Icon'
import { WeekButton } from '@/components/ui/WeekButton'

export function Header({
  title,
  onBack,
  onWeek,
}: {
  title?: string
  onBack?: () => void
  // Left out on My week itself.
  onWeek?: () => void
}) {
  return (
    <header className="app-header">
      {onBack ? (
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Go back">
          <Icon name="back" />
        </button>
      ) : (
        <div className="wordmark">
          gonna<span>.</span>
        </div>
      )}
      {title ? <span className="header-title">{title}</span> : <span />}
      {onWeek ? <WeekButton onClick={onWeek} /> : <span />}
    </header>
  )
}
