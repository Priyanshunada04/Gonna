import Image from 'next/image'
import { Icon } from '@/components/ui/Icon'

export function PlanRow({
  title,
  meta,
  image,
  time,
  onClick,
}: {
  title: string
  meta: string
  image: string
  time?: string // left out for Someday plans
  onClick: () => void
}) {
  return (
    <button className="plan-row" onClick={onClick}>
      {image ? (
        <Image src={image} alt="" width={50} height={50} unoptimized />
      ) : (
        <span className="plan-placeholder">
          <Icon name="link" />
        </span>
      )}
      <span className="plan-copy">
        <b>{title}</b>
        <small>{meta}</small>
        {time && <em>{time}</em>}
      </span>
      <Icon name="chevron" size={18} />
    </button>
  )
}
