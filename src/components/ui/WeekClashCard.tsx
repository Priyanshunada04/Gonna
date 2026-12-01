import { useEffect, useRef } from 'react'
import { type Suggestion } from '@/lib/free-time'
import { formatPlanTime, type Plan } from '@/lib/plans'

export type WeekClashView = { plan: Plan; commitment: string; suggestion: Suggestion | null }

// "[Plan] clashes with [commitment]. Move to [best window]?" Plans only move on Move.
// It takes focus when it appears, so it's read out and in view.
export function WeekClashCard({
  clash,
  onMove,
  onKeep,
}: {
  clash: WeekClashView
  onMove: () => void
  onKeep: () => void
}) {
  const { plan, commitment, suggestion } = clash
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'nearest' })
  }, [plan.id])
  return (
    <section className="question-card week-clash" aria-labelledby="week-clash-title">
      <span>SCHEDULE CONFLICT</span>
      <h3 id="week-clash-title" ref={heading} tabIndex={-1}>
        {plan.title} clashes with {commitment}.
        {suggestion ? ` Move to ${suggestion.label}?` : ' Nothing free fits in the next two weeks.'}
      </h3>
      {suggestion && (
        <p>
          {formatPlanTime(suggestion.when)} · {suggestion.reason}
        </p>
      )}
      <div>
        {suggestion && (
          <button className="primary-btn" onClick={onMove}>
            Move
          </button>
        )}
        <button className="outline-btn on-dark" onClick={onKeep}>
          Keep my time
        </button>
      </div>
    </section>
  )
}
