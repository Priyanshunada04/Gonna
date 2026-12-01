import { formatTime } from '@/lib/plans'
import { useClock } from '@/hooks/useClock'

export function StatusBar({ dark = false }: { dark?: boolean }) {
  const { now } = useClock()
  return (
    <div className={`status-bar ${dark ? 'status-dark' : ''}`}>
      <span>{formatTime(now)}</span>
      <div className="status-icons">
        <span className="signal" />
        <span className="wifi" />
        <span className="battery" />
      </div>
    </div>
  )
}
