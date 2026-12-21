import { useClock } from '@/hooks/useClock'
import { useSettings } from '@/hooks/useSettings'
import { findCheckInPlan } from '@/lib/outcomes'
import { findDuePlan, type Plan, seedNow, seedPlans, type View } from '@/lib/plans'

// Demo mode only: the demo clock, and "Reset demo data" on Settings. Real mode never calls
// these.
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
  const { settings } = useSettings()

  // Moving the demo clock into a plan's check-in window is what brings up the notification;
  // to the evening check-in time or later on a plan's day, "Did you make it?" (both from
  // Settings).
  const setDemoNow = (value: string) => {
    setNow(value)
    const due = findDuePlan(plans, value, settings.checkInLead)
    const checkIn = due ? undefined : findCheckInPlan(plans, value, settings.eveningHour)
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
