import { Icon } from '@/components/ui/Icon'

// The way into My week from every screen: a labeled button, not an avatar.
export function WeekButton({ onClick, dark = false }: { onClick: () => void; dark?: boolean }) {
  return (
    <button type="button" className={`week-btn ${dark ? 'on-dark' : ''}`} onClick={onClick}>
      <Icon name="calendar" size={18} />
      My week
    </button>
  )
}
