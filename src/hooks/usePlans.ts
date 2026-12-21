import { useClock } from '@/hooks/useClock'
import { useMode } from '@/hooks/useMode'
import { useStoredState } from '@/hooks/useStoredState'
import { applyPlanChanges } from '@/lib/calendar'
import { migratePlans, seedPlans, type Plan, type PlanOutcome } from '@/lib/plans'
import { storageKeys } from '@/lib/storage'

// The saved plans (localStorage "gonna.<mode>.plans"; the demo starts with the seed plans,
// real mode empty) and the changes every screen makes to them.
export function usePlans() {
  const { now } = useClock()
  const { mode } = useMode()
  const [plans, setPlans, loaded, storageFull] = useStoredState(
    storageKeys(mode).plans,
    mode === 'demo' ? seedPlans : [],
    migratePlans,
  )

  // A change of time counts as a move (the calendar event's SEQUENCE goes up).
  const updatePlan = (id: string, changes: Partial<Plan>) =>
    setPlans(plans.map((plan) => (plan.id === id ? applyPlanChanges(plan, changes) : plan)))

  // Records an outcome and when (for Home's "This month"). Returns the updated plans.
  const recordOutcome = (id: string, outcome: PlanOutcome) => {
    const next = plans.map((plan) =>
      plan.id === id ? { ...plan, outcome, resolvedAt: now } : plan,
    )
    setPlans(next)
    return next
  }

  // Undo for letting a plan go: its outcome comes back as it was.
  const restoreOutcome = (id: string, outcome: PlanOutcome, resolvedAt?: string) =>
    setPlans((current) =>
      current.map((plan) => (plan.id === id ? { ...plan, outcome, resolvedAt } : plan)),
    )

  // Storage full: drop the pictures of every plan but the newest; the save is retried as the
  // plans change.
  const removePictures = () => {
    const newest = plans.reduce<Plan | undefined>(
      (last, plan) => (!last || plan.savedAt > last.savedAt ? plan : last),
      undefined,
    )
    setPlans(plans.map((plan) => (plan === newest ? plan : { ...plan, image: '' })))
  }

  return {
    plans,
    setPlans,
    updatePlan,
    recordOutcome,
    restoreOutcome,
    loaded,
    storageFull,
    removePictures,
  }
}
