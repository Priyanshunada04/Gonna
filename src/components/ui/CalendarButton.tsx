import { Icon } from '@/components/ui/Icon'

// Real mode's "Add to calendar" (a text link, at least 44px tall like every tap target).
export function CalendarButton({
  onClick,
  dark,
  children = 'Add to calendar',
}: {
  onClick: () => void
  dark?: boolean
  children?: string
}) {
  return (
    <button
      type="button"
      className={`text-link calendar-link${dark ? ' on-dark' : ''}`}
      onClick={onClick}
    >
      <Icon name="calendar" size={16} />
      {children}
    </button>
  )
}
