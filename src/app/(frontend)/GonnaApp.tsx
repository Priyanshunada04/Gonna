'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  addMinutes,
  findNewClashes,
  findTimeClash,
  nextWeekTime,
  parseOpenHours,
  type Suggestion,
  suggestThisWeekend,
  suggestTimes,
  type TimeClash,
} from '@/lib/free-time'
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
import { type Toast, ToastRegion } from '@/components/ui/ToastRegion'
import { type WeekClashView } from '@/components/ui/WeekClashCard'
import { useStoredState } from '@/hooks/useStoredState'
import {
  type Commitment,
  findDuePlan,
  formatPlanTime,
  migratePlans,
  otherPlans,
  type Plan,
  type PlanOutcome,
  savedPlaceholderTitle,
  seedCommitments,
  seedNow,
  seedPlans,
  type View,
  type WhenChoice,
} from '@/lib/plans'
import {
  type EditableExtraction,
  emptyExtraction,
  type ReelExtraction,
} from '@/lib/reel-extraction'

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
  // The reel being saved, from /save?u= or the link screen. Cleared once the plan exists.
  const [reelUrl, setReelUrl] = useState(sharedReelUrl ?? '')
  // The just-saved plan the details step (screenshot or name) is filling in.
  const [detailsPlanId, setDetailsPlanId] = useState<string | null>(null)
  // After details: the chosen time clashes with them, and a better time to offer.
  const [reschedule, setReschedule] = useState<{
    planId: string
    clash: TimeClash
    suggestion: Suggestion
  } | null>(null)
  // After a week change: plans that now run into it, asked about one at a time on My week.
  const [weekClashes, setWeekClashes] = useState<{ planId: string; commitment: string }[]>([])
  const [commitments, setCommitments] = useStoredState('gonna.commitments', seedCommitments)
  const [plans, setPlans] = useStoredState('gonna.plans', seedPlans, migratePlans)
  const [now, setNow] = useStoredState('gonna.now', seedNow)
  const [selectedPlanId, setSelectedPlanId] = useState(seedPlans[0].id)
  const [extraction, setExtraction] = useState<ReelExtraction>(emptyExtraction)
  const [analysisFailed, setAnalysisFailed] = useState(false)
  const [screenshotPreview, setScreenshotPreview] = useState('')
  // Small JPEG of the analyzed screenshot, kept with the plan. '' when none could be made.
  const [screenshotThumbnail, setScreenshotThumbnail] = useState('')
  // One message at a time; a new one replaces the last.
  const [toast, setToast] = useState<Toast | null>(null)
  const selectedPlan = plans.find(({ id }) => id === selectedPlanId) ?? plans[0] ?? seedPlans[0]
  const detailsPlan = plans.find(({ id }) => id === detailsPlanId)
  const frame = useRef<HTMLDivElement>(null)

  const say = (message: string, undo?: () => void) =>
    setToast({
      id: Date.now(),
      message,
      undo:
        undo &&
        (() => {
          undo()
          setToast({ id: Date.now(), message: 'Undone.' })
        }),
    })
  const closeToast = useCallback(() => setToast(null), [])

  // Once the shared link has been used (or left), drop ?u= so a refresh can't save it twice.
  useEffect(() => {
    if (view !== initialView && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
  }, [initialView, view])

  // When the phone keyboard opens, keep the focused field in view above it.
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const onFocus = (event: FocusEvent) => {
      const target = event.target as HTMLElement
      if (!target.matches('input:not([type=file]), textarea')) return
      setTimeout(() => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
      }, 300)
    }
    element.addEventListener('focusin', onFocus)
    return () => element.removeEventListener('focusin', onFocus)
  }, [])

  const openWeek = () => {
    if (view !== 'week') setWeekFrom(view)
    setView('week')
  }

  const openPlan = (id: string) => {
    setSelectedPlanId(id)
    setView('moment')
  }

  const updatePlan = (id: string, changes: Partial<Plan>) =>
    setPlans(plans.map((plan) => (plan.id === id ? { ...plan, ...changes } : plan)))

  // Decision first: the plan exists as soon as a time is picked. Details are optional.
  const saveReel = ({ when, freeUntil }: WhenChoice) => {
    if (!reelUrl) return
    const plan: Plan = {
      id: `reel-${Date.now()}`,
      title: savedPlaceholderTitle,
      type: '',
      area: '',
      detail: '',
      when,
      freeUntil,
      pushCount: 0,
      outcome: 'planned',
      image: '',
      reelUrl,
      savedAt: now,
    }
    setPlans([...plans, plan])
    setSelectedPlanId(plan.id)
    setDetailsPlanId(plan.id)
    setReelUrl('')
    setView('details')
  }

  // The confirmation was shown right after "Save the plan"; the notification waits for the
  // check-in window (see setDemoNow).
  const finishDetails = (changes?: Partial<Plan>, message?: string) => {
    if (detailsPlan && changes) updatePlan(detailsPlan.id, changes)
    setDetailsPlanId(null)
    setView('home')
    if (message) say(message)
  }

  const saveDetails = (values: EditableExtraction) => {
    if (!detailsPlan) return
    const details: Partial<Plan> = {
      title: values.name.trim() || detailsPlan.title,
      type: values.type.trim(),
      area: values.area.trim(),
      hours: values.hours.trim(),
      detail: [values.hours.trim(), values.cost.trim(), values.dates.trim()]
        .filter(Boolean)
        .join(' · '),
      image: screenshotThumbnail || detailsPlan.image,
    }
    const plan = { ...detailsPlan, ...details }
    // Only if the chosen time clashes with what the details say: offer the best fitting time.
    const others = otherPlans(plans, plan.id)
    const hours = parseOpenHours(plan.hours)
    const clash = findTimeClash({ ...plan, hours, commitments, plans: others })
    const better =
      clash &&
      suggestTimes({ now, commitments, plans: others, type: plan.type, hours, count: 1 })[0]
    if (clash && better) {
      updatePlan(plan.id, details)
      setDetailsPlanId(null)
      setReschedule({ planId: plan.id, clash, suggestion: better })
      setView('reschedule')
      return
    }
    finishDetails(details, 'Details saved.')
  }

  const moveToSuggestion = () => {
    if (!reschedule) return
    const plan = plans.find(({ id }) => id === reschedule.planId)
    updatePlan(reschedule.planId, {
      when: reschedule.suggestion.when,
      freeUntil: reschedule.suggestion.freeUntil,
    })
    setReschedule(null)
    setView('home')
    say(`Moved ${plan?.title ?? 'it'} to ${formatPlanTime(reschedule.suggestion.when)}.`)
  }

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
      say(`Moved ${plan.title} to ${formatPlanTime(suggestion.when)}.`)
    }
    setWeekClashes((queue) => queue.filter(({ planId }) => planId !== plan.id))
  }

  // Records an outcome and when (for Home's "This month"). Returns the updated plans.
  const recordOutcome = (id: string, outcome: PlanOutcome) => {
    const next = plans.map((plan) =>
      plan.id === id ? { ...plan, outcome, resolvedAt: now } : plan,
    )
    setPlans(next)
    return next
  }

  // Going / Not anymore on the moment card, and Let it go on "Still want this?". Letting go
  // can be undone for a few seconds: the plan comes back as it was.
  const resolvePlan = (outcome: PlanOutcome) => {
    const { id, title, outcome: before, resolvedAt } = selectedPlan
    recordOutcome(id, outcome)
    setView('home')
    if (outcome === 'released')
      say(`Let go of ${title}.`, () =>
        setPlans((current) =>
          current.map((plan) => (plan.id === id ? { ...plan, outcome: before, resolvedAt } : plan)),
        ),
      )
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
    const week = 7 * 24 * 60
    const next = nextWeekTime({
      now,
      commitments,
      plans: otherPlans(plans, selectedPlan.id),
      when: selectedPlan.when,
      type: selectedPlan.type,
      hours: parseOpenHours(selectedPlan.hours),
    })
    let when = next?.when
    if (!when) {
      // Nothing fits in the two weeks after that: same time, a week (or more) later.
      const base = selectedPlan.when && selectedPlan.when > now ? selectedPlan.when : now
      const earliest = addMinutes(base, week)
      when = selectedPlan.when ?? earliest
      while (when < earliest) when = addMinutes(when, week)
    }
    updatePlan(selectedPlan.id, {
      when,
      freeUntil: next?.freeUntil,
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
    setCommitments(seedCommitments)
    setPlans(seedPlans)
    setNow(seedNow)
    setSelectedPlanId(seedPlans[0].id)
    setDetailsPlanId(null)
    setReschedule(null)
    setWeekClashes([])
    setReelUrl('')
    setToast(null)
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
            onAnalyzed={(result, failed, preview, thumbnail) => {
              setExtraction(result)
              setAnalysisFailed(failed)
              setScreenshotPreview(preview)
              setScreenshotThumbnail(thumbnail)
            }}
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
