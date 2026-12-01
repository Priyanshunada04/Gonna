import { formatTime, seedNow } from '@/lib/plans'

export function StatusBar({ dark = false, now = seedNow }: { dark?: boolean; now?: string }) {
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
