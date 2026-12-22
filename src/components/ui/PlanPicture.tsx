import { type ReactNode } from 'react'
import Image from 'next/image'
import { Icon } from '@/components/ui/Icon'
import { linkNoun, type Plan, planLabel, reelHref } from '@/lib/plans'

// The plan's own screenshot thumbnail, or the link icon (linking to the reel) when there's
// none. Never a stock photo.
export function PlanPicture({
  plan,
  className,
  label,
}: {
  plan: Plan
  className: string
  label: ReactNode
}) {
  return plan.image ? (
    <div className={className}>
      <Image src={plan.image} alt={planLabel(plan)} fill sizes="350px" unoptimized />
      <span>{label}</span>
    </div>
  ) : (
    <a
      className={`${className} no-image`}
      href={reelHref(plan)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={linkNoun(plan) === 'reel' ? 'Watch the reel again' : 'Open the link again'}
    >
      <Icon name="link" size={30} />
      <span>{label}</span>
    </a>
  )
}
