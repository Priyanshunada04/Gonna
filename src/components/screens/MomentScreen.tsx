import Image from 'next/image'
import { CalendarButton } from '@/components/ui/CalendarButton'
import { Icon } from '@/components/ui/Icon'
import { StatusBar } from '@/components/ui/StatusBar'
import { WeekButton } from '@/components/ui/WeekButton'
import {
  type Commitment,
  formatDay,
  formatPlanTime,
  parseLocal,
  type Plan,
  planFreeUntil,
  planMeta,
  type PlanOutcome,
  reelHref,
  type View,
} from '@/lib/plans'
import { useClock } from '@/hooks/useClock'
import { calendarOutOfDate } from '@/lib/calendar'

export function MomentScreen({
  plan,
  commitments,
  onOutcome,
  onPush,
  navigate,
  onWeek,
  onAddToCalendar,
}: {
  plan: Plan
  commitments: Commitment[]
  onOutcome: (outcome: PlanOutcome) => void
  onPush: () => void
  navigate: (view: View) => void
  onWeek: () => void
  // Real mode only.
  onAddToCalendar?: () => void
}) {
  const { now } = useClock()
  const isNow =
    !!plan.when &&
    Math.abs(parseLocal(plan.when).getTime() - parseLocal(now).getTime()) < 3 * 60 * 60 * 1000
  const freeUntil = plan.detail ? null : planFreeUntil(plan, commitments)
  return (
    <div className="screen moment-screen">
      <StatusBar dark />
      <main className="moment-content">
        <div className="moment-top">
          <div className="wordmark inverse">
            gonna<span>.</span>
          </div>
          <div className="moment-top-actions">
            <WeekButton onClick={onWeek} dark />
            <button type="button" className="moment-close" onClick={() => navigate('home')}>
              Close
            </button>
          </div>
        </div>
        {plan.image ? (
          <div className="moment-image">
            <Image src={plan.image} alt={plan.title} fill sizes="350px" unoptimized />
            <span>Saved {formatDay(plan.savedAt)}</span>
          </div>
        ) : (
          <a
            className="moment-image no-image"
            href={reelHref(plan)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="link" size={30} />
            <b>Watch the reel again</b>
            <span>Saved {formatDay(plan.savedAt)}</span>
          </a>
        )}
        <div className="moment-copy">
          <span className="moment-kicker">{isNow ? 'A GOOD TIME TO GO' : 'YOUR SAVED PLAN'}</span>
          <h1>{plan.title}</h1>
          <p>{[plan.area, plan.type].filter(Boolean).join(' · ') || planMeta(plan)}</p>
          <div className="moment-meta">
            <span>
              <small>WHEN</small>
              <b>{plan.when ? formatPlanTime(plan.when) : 'Someday'}</b>
            </span>
            {plan.detail ? (
              <span>
                <small>DETAILS</small>
                <b>{plan.detail}</b>
              </span>
            ) : (
              freeUntil && (
                <span>
                  <small>FREE UNTIL</small>
                  <b>{freeUntil}</b>
                </span>
              )
            )}
          </div>
          <a
            className="text-link on-dark"
            href={reelHref(plan)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open original reel <Icon name="arrow" size={16} />
          </a>
          {onAddToCalendar && plan.when && plan.outcome === 'planned' && (
            <>
              <CalendarButton onClick={onAddToCalendar} dark>
                {calendarOutOfDate(plan) ? 'Add the new time to my calendar' : 'Add to calendar'}
              </CalendarButton>
              {calendarOutOfDate(plan) && (
                <p className="calendar-note">
                  Delete the old event by hand: a downloaded file can’t change it.
                </p>
              )}
            </>
          )}
        </div>
        <div className="moment-actions">
          <button className="primary-btn" onClick={() => onOutcome('went')}>
            Going <Icon name="arrow" />
          </button>
          <div>
            <button className="outline-btn on-dark" onClick={onPush}>
              Next week
            </button>
            <button className="outline-btn on-dark" onClick={() => onOutcome('released')}>
              Not anymore
            </button>
          </div>
        </div>
      </main>
    </div>
  )
}
