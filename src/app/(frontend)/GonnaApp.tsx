'use client'

import { useEffect, useRef, useState } from 'react'
import { suggestThisWeekend, suggestTimes } from '@/lib/free-time'
import { asksStillWant, findCheckInPlan, monthStats } from '@/lib/outcomes'
import { CheckInScreen } from '@/components/screens/CheckInScreen'
import { ConfirmScreen } from '@/components/screens/ConfirmScreen'
import { DetailsScreen } from '@/components/screens/DetailsScreen'
import { HomeScreen } from '@/components/screens/HomeScreen'
import { LockScreen } from '@/components/screens/LockScreen'
import { MomentScreen } from '@/components/screens/MomentScreen'
import { MyWeekScreen } from '@/components/screens/MyWeekScreen'
import { QuickSaveScreen } from '@/components/screens/QuickSaveScreen'
import { RescheduleScreen } from '@/components/screens/RescheduleScreen'
import { SaveScreen } from '@/components/screens/SaveScreen'
import { ScreenshotScreen } from '@/components/screens/ScreenshotScreen'
import { StillWantScreen } from '@/components/screens/StillWantScreen'
import { DemoClock } from '@/components/ui/DemoClock'
import { ToastRegion } from '@/components/ui/ToastRegion'
import { useStoredState } from '@/hooks/useStoredState'
import { useCommitments } from '@/hooks/useCommitments'
import { useKeepFieldInView } from '@/hooks/useKeepFieldInView'
import { usePlans } from '@/hooks/usePlans'
import { useSaveFlow } from '@/hooks/useSaveFlow'
import { useToast } from '@/hooks/useToast'
import {
  findDuePlan,
  formatPlanTime,
  nextWeekWhen,
  type PlanOutcome,
  seedNow,
  seedPlans,
  type View,
} from '@/lib/plans'

function App({
  initialView = 'home',
  sharedReelUrl,
}: {
  initialView?: View
  // From /save?u=, already validated by parseReelLink.
  sharedReelUrl?: string
}) {
  const [view, setView] = useState<View>(
    initialView === 'quick-save' && !sharedReelUrl ? 'save' : initialView,
  )
  // Where My week's back button returns to (it opens from every screen).
  const [weekFrom, setWeekFrom] = useState<View>('home')
  const [now, setNow] = useStoredState('gonna.now', seedNow)
  const { toast, say, closeToast } = useToast()
  const { plans, setPlans, updatePlan, recordOutcome, restoreOutcome } = usePlans(now)
  const { commitments, changeWeek, removeCommitment, weekClash, answerWeekClash, resetWeek } =
    useCommitments({ now, plans, updatePlan, say })
  const [selectedPlanId, setSelectedPlanId] = useState(seedPlans[0].id)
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
    now,
    plans,
    setPlans,
    updatePlan,
    commitments,
    say,
    setView,
    setSelectedPlanId,
  })
  const selectedPlan = plans.find(({ id }) => id === selectedPlanId) ?? plans[0] ?? seedPlans[0]
  const frame = useRef<HTMLDivElement>(null)

  // Once the shared link has been used (or left), drop ?u= so a refresh can't save it twice.
  useEffect(() => {
    if (view !== initialView && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
  }, [initialView, view])

  useKeepFieldInView(frame)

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

  // "Did you make it?": record it, then ask about the day's next plan, if any.
  const answerCheckIn = (outcome: 'went' | 'not-this-time') => {
    const next = findCheckInPlan(recordOutcome(selectedPlan.id, outcome), now)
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

  const renderView = () => {
    switch (view) {
      case 'week':
        return (
          <MyWeekScreen
            now={now}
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
            now={now}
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
            now={now}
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
            now={now}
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
            now={now}
            plan={detailsPlan}
            onScreenshot={() => setView('add-screenshot')}
            onName={(name) => finishDetails({ title: name }, `Saved as “${name}”.`)}
            onSkip={() => finishDetails()}
            onWeek={openWeek}
          />
        )
      case 'add-screenshot':
        if (!detailsPlan) break
        return (
          <ScreenshotScreen
            navigate={setView}
            now={now}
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
            now={now}
            onSave={saveDetails}
            extraction={extraction}
            analysisFailed={analysisFailed}
            screenshotPreview={screenshotPreview}
            onWeek={openWeek}
          />
        )
      case 'lock':
        return (
          <LockScreen navigate={setView} now={now} plan={selectedPlan} commitments={commitments} />
        )
      case 'checkin':
        if (selectedPlan.outcome !== 'planned' || !selectedPlan.when) break
        return (
          <CheckInScreen
            now={now}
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
              now={now}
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
            now={now}
            commitments={commitments}
            navigate={setView}
            onOutcome={resolvePlan}
            onPush={pushPlan}
            onWeek={openWeek}
          />
        )
    }
    return (
      <HomeScreen
        now={now}
        plans={plans}
        openPlan={openPlan}
        navigate={setView}
        onWeek={openWeek}
      />
    )
  }

  return (
    <div className="demo-stage">
      <div className="phone-frame" ref={frame}>
        {renderView()}
        <ToastRegion toast={toast} onClose={closeToast} />
        <DemoClock now={now} setNow={setDemoNow} onReset={resetDemo} />
      </div>
      <div className="desktop-note">
        <b>Gonna</b>
        <span>Save the plan, not just the reel.</span>
      </div>
    </div>
  )
}

export default App
