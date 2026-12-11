import { type ReactNode } from 'react'
import { Icon, type IconName } from '@/components/ui/Icon'

export function PrimaryButton({
  children,
  onClick,
  icon,
  disabled,
  describedBy,
}: {
  children: ReactNode
  onClick?: () => void
  icon?: IconName
  disabled?: boolean
  // The id of the line saying why it's disabled, or what happens next.
  describedBy?: string
}) {
  return (
    <button
      className="primary-btn"
      onClick={onClick}
      disabled={disabled}
      aria-describedby={describedBy}
    >
      {children}
      {icon && <Icon name={icon} />}
    </button>
  )
}
