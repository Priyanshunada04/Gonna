import { useEffect, useRef, useState } from 'react'
import { findCatchUpCheckIn } from '@/lib/check-ins'
import { findCheckInPlan } from '@/lib/outcomes'
import { useCalendar } from '@/hooks/useCalendar'
import { useClock } from '@/hooks/useClock'
import { useCommitments } from '@/hooks/useCommitments'
import { useDemoControls } from '@/hooks/useDemoControls'
import { useEntryRoute } from '@/hooks/useEntryRoute'
import { useHomeScreenTip } from '@/hooks/useHomeScreenTip'
import { useKeepFieldInView } from '@/hooks/useKeepFieldInView'
import { useMode } from '@/hooks/useMode'
import { usePlans } from '@/hooks/usePlans'
import { useSaveFlow } from '@/hooks/useSaveFlow'
import { useSettings } from '@/hooks/useSettings'
import { useToast } from '@/hooks/useToast'
import {
  formatPlanTime,
  nextWeekWhen,
  planLabel,
  type PlanOutcome,
  seedPlans,
  type View,
} from '@/lib/plans'

export type AppProps = {
  initialView?: View
  // From /save?u=, already validated by parseReelLink.
  sharedReelUrl?: string
  // From /plan/<id> (initialView 'plan-link').
  planId?: string
}

// The app's state and what every screen can do with it. GonnaApp.tsx renders the frame and
// AppViews.tsx the current screen.
export function useAppState({ initialView = 'home', sharedReelUrl, planId }: AppProps) {
  const { mode, firstRunDone, enterDemo, exitDemo, finishFirstRun, deleteAllData } = useMode()
  const { settings } = useSettings()
  const [view, setView] = useState<View>(() => {
    const start = initialView === 'quick-save' && !sharedReelUrl ? 'save' : initialView
    // A shared link goes straight to "When?"; only a plain first open shows the first run.
    return mode === 'real' && !firstRunDone && start === 'home' ? 'first-run' : start
  })
  // Where My week's back button returns to (it opens from every screen).
  const [weekFrom, setWeekFrom] = useState<View>('home')
  const { now } = useClock()
  const { toast, say, closeToast } = useToast()
  const {
    plans,
    setPlans,
    updatePlan,
    recordOutcome,
    restoreOutcome,
    loaded,
    storageFull,
    removePictures,
  } = usePlans()
  const { commitments, changeWeek, removeCommitment, weekClash, answerWeekClash, resetWeek } =
    useCommitments({ plans, updatePlan, say })
  const { calendarOn, addToCalendar, dismissCalendarUpdate } = useCalendar({ updatePlan, say })
  const [selectedPlanId, setSelectedPlanId] = useState(planId ?? seedPlans[0].id)
  const {
    reelUrl,
    setReelUrl,
    detailsPlan,
    reschedule,
    setReschedule,
    extraction,
    analysisFailed,
    typingDetails,
    screenshotPreview,
    onAnalyzed,
    typeDetails,
    saveReel,
    finishDetails,
    saveDetails,
    moveToSuggestion,
    resetSaveFlow,
    readNow,
    readingLater,
  } = useSaveFlow({
    sharedReelUrl,
    plans,
    setPlans,
    updatePlan,
    commitments,
    say,
    setView,
    setSelectedPlanId,
  })
  const selectedPlan = plans.find(({ id }) => id === selectedPlanId) ?? plans[0] ?? seedPlans[0]
  const { setDemoNow, resetDemo } = useDemoControls({
    plans,
    setPlans,
    view,
    setView,
    setSelectedPlanId,
    resetWeek,
    resetSaveFlow,
    closeToast,
  })
  const frame = useRef<HTMLDivElement>(null)
  // The privacy note: where its back button returns to, and the section it opens at.
  const [privacyFrom, setPrivacyFrom] = useState<View>('settings')
  const [privacySection, setPrivacySection] = useState<'storage' | undefined>()
  const openPrivacy = (section?: 'storage') => {
    setPrivacyFrom(view)
    setPrivacySection(section)
    setView('privacy')
  }
  const { showTip, dismissTip } = useHomeScreenTip(plans.length)
  // The first run after its step 1 (the 'first-run' view): 2 is My week, 3 is one save.
  const [onboarding, setOnboarding] = useState<2 | 3 | null>(null)
  const onboard = (step: 2 | 3 | null) => {
    setOnboarding(step)
    if (step === 2) setWeekFrom('first-run')
    setView(step === 2 ? 'week' : step === 3 ? 'save' : 'home')
  }

  useEntryRoute({ initialView, view, setView, plans, loaded, planId })
  useKeepFieldInView(frame)

  // Real mode, on every tick and every open, from Home: "Did you make it?" for a plan whose
  // evening has come (or was missed in the last 7 days), oldest first, once per plan.
  useEffect(() => {
    if (mode !== 'real' || view !== 'home') return
    const due = findCatchUpCheckIn(plans, now, settings.eveningHour)
    if (!due) return
    updatePlan(due.id, { checkInAskedAt: now })
    setSelectedPlanId(due.id)
    setView('checkin')
    // updatePlan changes with plans, which is already a dependency.
  }, [mode, view, plans, now, settings.eveningHour])

  const openWeek = () => {
    if (view !== 'week') setWeekFrom(view)
    setView('week')
  }

  const goHome = () => setView(firstRunDone ? 'home' : 'first-run')

  const openPlan = (id: string) => {
    setSelectedPlanId(id)
    setView('moment')
  }

  // Going / Not anymore on the moment card, and Let it go on "Still want this?". Letting go
  // can be undone for a few seconds: the plan comes back as it was.
  const resolvePlan = (outcome: PlanOutcome) => {
    const { id, outcome: before, resolvedAt } = selectedPlan
    const title = planLabel(selectedPlan)
    recordOutcome(id, outcome)
    setView('home')
    if (outcome === 'released')
      say(`Let go of ${title}.`, () => restoreOutcome(id, before, resolvedAt))
    else if (outcome === 'went') say(`Marked as going: ${title}.`)
  }

  // "Did you make it?": record it, then ask about the next plan, if any (the demo asks about
  // the day's next plan here; real mode goes Home, where the check above asks the next one).
  const answerCheckIn = (outcome: 'went' | 'not-this-time') => {
    const updated = recordOutcome(selectedPlan.id, outcome)
    const next = mode === 'demo' ? findCheckInPlan(updated, now, settings.eveningHour) : undefined
    say(outcome === 'went' ? 'Saved. Glad you went.' : 'Saved. Not this time.')
    if (next) setSelectedPlanId(next.id)
    else setView('home')
  }

  // "Next week": the first free window that fits the plan, at least 7 days after its time or
  // now, whichever is later (so a plan that already passed doesn't land in the past again).
  const pushPlan = () => {
    const { when, freeUntil } = nextWeekWhen({ plan: selectedPlan, plans, commitments, now })
    updatePlan(selectedPlan.id, {
      when,
      freeUntil,
      pushCount: selectedPlan.pushCount + 1,
    })
    setView('home')
    say(`Moved ${planLabel(selectedPlan)} to ${formatPlanTime(when)}.`)
  }

  return {
    storageFull,
    removePictures,
    readNow,
    readingLater,
    onboarding,
    setOnboarding,
    onboard,
    privacyFrom,
    privacySection,
    openPrivacy,
    showTip,
    dismissTip,
    mode,
    firstRunDone,
    enterDemo,
    exitDemo,
    finishFirstRun,
    deleteAllData,
    settings,
    view,
    setView,
    weekFrom,
    setWeekFrom,
    now,
    toast,
    say,
    closeToast,
    plans,
    setPlans,
    updatePlan,
    recordOutcome,
    restoreOutcome,
    loaded,
    commitments,
    changeWeek,
    removeCommitment,
    weekClash,
    answerWeekClash,
    resetWeek,
    calendarOn,
    addToCalendar,
    dismissCalendarUpdate,
    selectedPlanId,
    setSelectedPlanId,
    reelUrl,
    setReelUrl,
    detailsPlan,
    reschedule,
    setReschedule,
    extraction,
    analysisFailed,
    typingDetails,
    typeDetails,
    screenshotPreview,
    onAnalyzed,
    saveReel,
    finishDetails,
    saveDetails,
    moveToSuggestion,
    resetSaveFlow,
    selectedPlan,
    setDemoNow,
    resetDemo,
    openWeek,
    goHome,
    openPlan,
    resolvePlan,
    answerCheckIn,
    pushPlan,
    frame,
    sharedReelUrl,
    planId,
    initialView,
  }
}

export type AppState = ReturnType<typeof useAppState>
