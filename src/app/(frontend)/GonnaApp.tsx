'use client'

import { useEffect, useRef, useState } from 'react'
import { suggestThisWeekend, suggestTimes } from '@/lib/free-time'
import { findBannerPlan, findCatchUpCheckIn } from '@/lib/check-ins'
import { findCalendarUpdate } from '@/lib/calendar'
import { asksStillWant, findCheckInPlan, monthStats } from '@/lib/outcomes'
import { CheckInScreen } from '@/components/screens/CheckInScreen'
import { ConfirmScreen } from '@/components/screens/ConfirmScreen'
import { DetailsScreen } from '@/components/screens/DetailsScreen'
import { FirstRunScreen } from '@/components/screens/FirstRunScreen'
import { HomeScreen } from '@/components/screens/HomeScreen'
import { LockScreen } from '@/components/screens/LockScreen'
import { MomentScreen } from '@/components/screens/MomentScreen'
import { MyWeekScreen } from '@/components/screens/MyWeekScreen'
import { PlanMissingScreen } from '@/components/screens/PlanMissingScreen'
import { QuickSaveScreen } from '@/components/screens/QuickSaveScreen'
import { RescheduleScreen } from '@/components/screens/RescheduleScreen'
import { SaveScreen } from '@/components/screens/SaveScreen'
import { ScreenshotScreen } from '@/components/screens/ScreenshotScreen'
import { StillWantScreen } from '@/components/screens/StillWantScreen'
import { DemoClock } from '@/components/ui/DemoClock'
import { ToastRegion } from '@/components/ui/ToastRegion'
import { useCalendar } from '@/hooks/useCalendar'
import { ClockProvider, useClock } from '@/hooks/useClock'
import { useCommitments } from '@/hooks/useCommitments'
import { useDemoControls } from '@/hooks/useDemoControls'
import { useKeepFieldInView } from '@/hooks/useKeepFieldInView'
import { ModeProvider, useMode } from '@/hooks/useMode'
import { usePlans } from '@/hooks/usePlans'
import { useSaveFlow } from '@/hooks/useSaveFlow'
import { useToast } from '@/hooks/useToast'
import { formatPlanTime, nextWeekWhen, type PlanOutcome, seedPlans, type View } from '@/lib/plans'

function App({
  initialView = 'home',
  sharedReelUrl,
  planId,
}: {
  initialView?: View
  // From /save?u=, already validated by parseReelLink.
  sharedReelUrl?: string
  // From /plan/<id> (initialView 'plan-link').
  planId?: string
}) {
  const { mode, firstRunDone, enterDemo, exitDemo, finishFirstRun } = useMode()
  const [view, setView] = useState<View>(() => {
    const start = initialView === 'quick-save' && !sharedReelUrl ? 'save' : initialView
    // A shared link goes straight to "When?"; only a plain first open shows the first run.
    return mode === 'real' && !firstRunDone && start === 'home' ? 'first-run' : start
  })
  // Where My week's back button returns to (it opens from every screen).
  const [weekFrom, setWeekFrom] = useState<View>('home')
  const { now } = useClock()
  const { toast, say, closeToast } = useToast()
  const { plans, setPlans, updatePlan, recordOutcome, restoreOutcome, loaded } = usePlans()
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
    screenshotPreview,
    onAnalyzed,
    saveReel,
    finishDetails,
    saveDetails,
    moveToSuggestion,
    resetSaveFlow,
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

  // Once the shared link has been used (or left), drop ?u= so a refresh can't save it twice.
  useEffect(() => {
    if (view !== initialView && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
  }, [initialView, view])

  useKeepFieldInView(frame)

  // /plan/<id>: once the plans are read, that plan's moment card, or plan-missing.
  useEffect(() => {
    if (view !== 'plan-link' || !loaded) return
    setView(plans.some(({ id }) => id === planId) ? 'moment' : 'plan-missing')
  }, [view, loaded, plans, planId])

  // Real mode, on every tick and every open, from Home: "Did you make it?" for a plan whose
  // evening has come (or was missed in the last 7 days), oldest first, once per plan.
  useEffect(() => {
    if (mode !== 'real' || view !== 'home') return
    const due = findCatchUpCheckIn(plans, now)
    if (!due) return
    updatePlan(due.id, { checkInAskedAt: now })
    setSelectedPlanId(due.id)
    setView('checkin')
    // updatePlan changes with plans, which is already a dependency.
  }, [mode, view, plans, now])

  const openWeek = () => {
    if (view !== 'week') setWeekFrom(view)
    setView('week')
  }

  const openPlan = (id: string) => {
    setSelectedPlanId(id)
    setView('moment')
  }

  // Going / Not anymore on the moment card, and Let it go on "Still want this?". Letting go
  // can be undone for a few seconds: the plan comes back as it was.
  const resolvePlan = (outcome: PlanOutcome) => {
    const { id, title, outcome: before, resolvedAt } = selectedPlan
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
    const next = mode === 'demo' ? findCheckInPlan(updated, now) : undefined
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
    say(`Moved ${selectedPlan.title} to ${formatPlanTime(when)}.`)
  }

  const renderView = () => {
    switch (view) {
      case 'first-run':
        return (
          <FirstRunScreen
            onSetUpWeek={() => {
              finishFirstRun()
              setWeekFrom('home')
              setView('week')
            }}
            onTryDemo={enterDemo}
          />
        )
      case 'plan-link':
        return <div className="screen" aria-busy="true" />
      case 'plan-missing':
        return (
          <PlanMissingScreen
            onHome={() => setView(firstRunDone ? 'home' : 'first-run')}
            onWeek={openWeek}
          />
        )
      case 'week':
        return (
          <MyWeekScreen
            commitments={commitments}
            onApply={(next) => {
              changeWeek(next)
              say('Week updated.')
            }}
            onRemove={removeCommitment}
            onAdd={(item) => {
              changeWeek([...commitments, item])
              say('Added a study block today.')
            }}
            clash={weekClash}
            onMoveClash={() => answerWeekClash(true)}
            onKeepClash={() => answerWeekClash(false)}
            onBack={() => setView(weekFrom === 'week' ? 'home' : weekFrom)}
          />
        )
      case 'save':
        return (
          <SaveScreen
            initialLink={reelUrl}
            onContinue={(link) => {
              setReelUrl(link)
              setView('quick-save')
            }}
            onBack={() => {
              setReelUrl('')
              setView('home')
            }}
            onWeek={openWeek}
          />
        )
      case 'quick-save':
        if (!reelUrl) break
        return (
          <QuickSaveScreen
            reelUrl={reelUrl}
            suggestions={suggestTimes({ now, commitments, plans })}
            weekend={suggestThisWeekend({ now, commitments, plans })}
            onSave={saveReel}
            onBack={() => setView('save')}
            onWeek={openWeek}
          />
        )
      case 'reschedule': {
        const plan = reschedule && plans.find(({ id }) => id === reschedule.planId)
        if (!reschedule || !plan) break
        return (
          <RescheduleScreen
            plan={plan}
            clash={reschedule.clash}
            suggestion={reschedule.suggestion}
            onMove={moveToSuggestion}
            onKeep={() => {
              setReschedule(null)
              setView('home')
              say(plan.when ? `Saved for ${formatPlanTime(plan.when)}.` : 'Saved.')
            }}
            onWeek={openWeek}
          />
        )
      }
      case 'details':
        if (!detailsPlan) break
        return (
          <DetailsScreen
            plan={detailsPlan}
            onScreenshot={() => setView('add-screenshot')}
            onName={(name) => finishDetails({ title: name }, `Saved as “${name}”.`)}
            onSkip={() => finishDetails()}
            onWeek={openWeek}
            onAddToCalendar={calendarOn ? () => addToCalendar(detailsPlan) : undefined}
          />
        )
      case 'add-screenshot':
        if (!detailsPlan) break
        return (
          <ScreenshotScreen
            navigate={setView}
            plan={detailsPlan}
            onWeek={openWeek}
            onAnalyzed={onAnalyzed}
          />
        )
      case 'confirm':
        if (!detailsPlan) break
        return (
          <ConfirmScreen
            navigate={setView}
            onSave={saveDetails}
            extraction={extraction}
            analysisFailed={analysisFailed}
            screenshotPreview={screenshotPreview}
            onWeek={openWeek}
          />
        )
      case 'lock':
        return <LockScreen navigate={setView} plan={selectedPlan} commitments={commitments} />
      case 'checkin':
        if (selectedPlan.outcome !== 'planned' || !selectedPlan.when) break
        return (
          <CheckInScreen
            plan={{ ...selectedPlan, when: selectedPlan.when }}
            onAnswer={answerCheckIn}
            onLater={() => setView('home')}
            onWeek={openWeek}
          />
        )
      case 'moment':
        if (asksStillWant(selectedPlan))
          return (
            <StillWantScreen
              plan={selectedPlan}
              cleared={monthStats(plans, now).cleared}
              onKeep={() => {
                updatePlan(selectedPlan.id, { keptAtPush: selectedPlan.pushCount })
                say(`Kept ${selectedPlan.title}.`)
              }}
              onLetGo={() => resolvePlan('released')}
              onLater={() => setView('home')}
              onWeek={openWeek}
            />
          )
        return (
          <MomentScreen
            plan={selectedPlan}
            commitments={commitments}
            navigate={setView}
            onOutcome={resolvePlan}
            onPush={pushPlan}
            onWeek={openWeek}
            onAddToCalendar={calendarOn ? () => addToCalendar(selectedPlan) : undefined}
          />
        )
    }
    const banner = mode === 'real' ? findBannerPlan(plans, now) : undefined
    const calendarUpdate = calendarOn ? findCalendarUpdate(plans, now) : undefined
    return (
      <HomeScreen
        plans={plans}
        openPlan={openPlan}
        navigate={setView}
        onWeek={openWeek}
        name={mode === 'demo' ? 'Priyanshu' : undefined}
        banner={banner}
        onDismissBanner={() => banner && updatePlan(banner.id, { bannerDismissedFor: banner.when })}
        calendarUpdate={calendarUpdate}
        onAddNewTime={() => calendarUpdate && addToCalendar(calendarUpdate)}
        onDismissCalendarUpdate={() => calendarUpdate && dismissCalendarUpdate(calendarUpdate)}
      />
    )
  }

  return (
    <div className="demo-stage">
      <div className="phone-frame" ref={frame}>
        {renderView()}
        <ToastRegion toast={toast} onClose={closeToast} />
        {mode === 'demo' && <DemoClock setNow={setDemoNow} onReset={resetDemo} onExit={exitDemo} />}
      </div>
      <div className="desktop-note">
        <b>Gonna</b>
        <span>Save the plan, not just the reel.</span>
      </div>
    </div>
  )
}

type AppProps = Parameters<typeof App>[0]

// One app per mode: switching between demo and real mounts it afresh, so the two never share
// data. "Now" comes from the mode's clock (see useClock); every screen reads it from there.
function ModeScope(props: AppProps) {
  const { mode } = useMode()
  return (
    <ClockProvider key={mode} mode={mode}>
      <App {...props} />
    </ClockProvider>
  )
}

// Until the mode is known (it lives in this browser's storage), an empty frame.
const loadingFrame = (
  <div className="demo-stage">
    <div className="phone-frame" />
    <div className="desktop-note">
      <b>Gonna</b>
      <span>Save the plan, not just the reel.</span>
    </div>
  </div>
)

export default function GonnaApp(props: AppProps) {
  return (
    <ModeProvider loading={loadingFrame} forceReal={!!props.planId}>
      <ModeScope {...props} />
    </ModeProvider>
  )
}
