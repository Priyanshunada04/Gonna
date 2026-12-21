import { useState } from 'react'
import type { WeekClashView } from '@/components/ui/WeekClashCard'
import { useClock } from '@/hooks/useClock'
import { useMode } from '@/hooks/useMode'
import { useStoredState } from '@/hooks/useStoredState'
import { findNewClashes, parseOpenHours, suggestTimes } from '@/lib/free-time'
import {
  formatPlanTime,
  otherPlans,
  planLabel,
  seedCommitments,
  type Commitment,
  type Plan,
} from '@/lib/plans'
import { storageKeys } from '@/lib/storage'

// My week (localStorage "gonna.<mode>.commitments"; the demo starts with the sample week) and the plans a
// week change now clashes with, asked about one at a time. Nothing moves without "Move".
export function useCommitments({
  plans,
  updatePlan,
  say,
}: {
  plans: Plan[]
  updatePlan: (id: string, changes: Partial<Plan>) => void
  say: (message: string, undo?: () => void) => void
}) {
  const { now } = useClock()
  // After a week change: plans that now run into it, asked about one at a time on My week.
  const [weekClashes, setWeekClashes] = useState<{ planId: string; commitment: string }[]>([])
  const { mode } = useMode()
  const [commitments, setCommitments] = useStoredState<Commitment[]>(
    storageKeys(mode).commitments,
    mode === 'demo' ? seedCommitments : [],
  )

  // Every week change (parse-week's "Looks right", Remove, Add) goes through here, so any plan
  // it now clashes with is asked about. Nothing moves without "Move".
  const changeWeek = (next: Commitment[]) => {
    const found = findNewClashes({ now, before: commitments, after: next, plans })
    setCommitments(next)
    setWeekClashes((queue) => [
      ...queue.filter(({ planId }) => !found.some(({ plan }) => plan.id === planId)),
      ...found.map(({ plan, commitment }) => ({ planId: plan.id, commitment: commitment.title })),
    ])
  }

  // Remove, with Undo: puts it back where it was.
  const removeCommitment = (item: Commitment) => {
    const index = commitments.findIndex(({ id }) => id === item.id)
    changeWeek(commitments.filter(({ id }) => id !== item.id))
    say(`Removed ${item.title}.`, () =>
      setCommitments((current) =>
        current.some(({ id }) => id === item.id)
          ? current
          : [...current.slice(0, index), item, ...current.slice(index)],
      ),
    )
  }

  const weekClash: WeekClashView | null = (() => {
    for (const { planId, commitment } of weekClashes) {
      const plan = plans.find(({ id }) => id === planId)
      if (!plan || plan.outcome !== 'planned' || !plan.when) continue
      const suggestion =
        suggestTimes({
          now,
          commitments,
          plans: otherPlans(plans, plan.id),
          type: plan.type,
          hours: parseOpenHours(plan.hours),
          count: 1,
        })[0] ?? null
      return { plan, commitment, suggestion }
    }
    return null
  })()

  const answerWeekClash = (move: boolean) => {
    if (!weekClash) return
    const { plan, suggestion } = weekClash
    if (move && suggestion) {
      updatePlan(plan.id, { when: suggestion.when, freeUntil: suggestion.freeUntil })
      say(`Moved ${planLabel(plan)} to ${formatPlanTime(suggestion.when)}.`)
    }
    setWeekClashes((queue) => queue.filter(({ planId }) => planId !== plan.id))
  }

  const resetWeek = () => {
    setCommitments(seedCommitments)
    setWeekClashes([])
  }

  return { commitments, changeWeek, removeCommitment, weekClash, answerWeekClash, resetWeek }
}
