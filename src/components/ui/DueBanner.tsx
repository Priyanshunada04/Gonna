import Image from 'next/image'
import { Icon } from '@/components/ui/Icon'
import { useClock } from '@/hooks/useClock'
import { minutesUntil } from '@/lib/check-ins'
import { formatShortTime } from '@/lib/free-time'
import { planLabel, planMeta, type Plan } from '@/lib/plans'

// Real mode: a plan's moment card as a banner at the top of Home, from 30 minutes before it
// until 30 minutes after it starts (findBannerPlan). "Not now" hides it for this time.
export function DueBanner({
  plan,
  onOpen,
  onDismiss,
}: {
  plan: Plan & { when: string }
  onOpen: () => void
  onDismiss: () => void
}) {
  const { now } = useClock()
  const minutes = minutesUntil(plan.when, now)
  const status =
    minutes > 1
      ? `Starts in ${minutes} min`
      : minutes >= -1
        ? 'Starting now'
        : `Started ${-minutes} min ago`
  return (
    <section className="due-banner" aria-label="Plan coming up">
      <button className="today-card" onClick={onOpen}>
        <div className="today-top">
          <span>
            <i />
            {minutes > 1 ? 'COMING UP' : 'HAPPENING NOW'}
          </span>
          <span>{status}</span>
        </div>
        <div className={`today-body${plan.image ? '' : ' no-image'}`}>
          {plan.image && <Image src={plan.image} alt="" width={91} height={105} unoptimized />}
          <div>
            <h2>{planLabel(plan)}</h2>
            <p>{planMeta(plan)}</p>
            {plan.freeUntil && <span>You’re free until {formatShortTime(plan.freeUntil)}</span>}
          </div>
        </div>
        <div className="today-link">
          <span>Open your plan</span>
          <Icon name="arrow" size={16} />
        </div>
      </button>
      <button className="text-link due-banner-dismiss" onClick={onDismiss}>
        Not now
      </button>
    </section>
  )
}
