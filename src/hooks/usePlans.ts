import { useClock } from '@/hooks/useClock'
import { useStoredState } from '@/hooks/useStoredState'
import { migratePlans, seedPlans, type Plan, type PlanOutcome } from '@/lib/plans'

// The saved plans (localStorage "gonna.plans", seeded with the demo plans) and the changes
// every screen makes to them.
export function usePlans() {
  const { now } = useClock()
  const [plans, setPlans] = useStoredState('gonna.plans', seedPlans, migratePlans)

  const updatePlan = (id: string, changes: Partial<Plan>) =>
    setPlans(plans.map((plan) => (plan.id === id ? { ...plan, ...changes } : plan)))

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

  return { plans, setPlans, updatePlan, recordOutcome, restoreOutcome }
}
