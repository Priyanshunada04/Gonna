import { useClock } from '@/hooks/useClock'
import { findCheckInPlan } from '@/lib/outcomes'
import { findDuePlan, type Plan, seedNow, seedPlans, type View } from '@/lib/plans'

// Demo mode only: the demo clock's two controls. Real mode never calls these.
export function useDemoControls({
  plans,
  setPlans,
  view,
  setView,
  setSelectedPlanId,
  resetWeek,
  resetSaveFlow,
  closeToast,
}: {
  plans: Plan[]
  setPlans: (plans: Plan[]) => void
  view: View
  setView: (view: View) => void
  setSelectedPlanId: (id: string) => void
  resetWeek: () => void
  resetSaveFlow: () => void
  closeToast: () => void
}) {
  const { setNow } = useClock()

  // Moving the demo clock into a plan's check-in window is what brings up the notification;
  // to 8 PM or later on a plan's day, "Did you make it?".
  const setDemoNow = (value: string) => {
    setNow(value)
    const due = findDuePlan(plans, value)
    const checkIn = due ? undefined : findCheckInPlan(plans, value)
    if (due) {
      setSelectedPlanId(due.id)
      setView('lock')
    } else if (checkIn) {
      setSelectedPlanId(checkIn.id)
      setView('checkin')
    } else if (view === 'lock' || view === 'checkin') {
      setView('home')
    }
  }

  const resetDemo = () => {
    resetWeek()
    setPlans(seedPlans)
    setNow(seedNow)
    setSelectedPlanId(seedPlans[0].id)
    resetSaveFlow()
    closeToast()
    setView('home')
  }

  return { setDemoNow, resetDemo }
}
