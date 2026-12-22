import { suggestThisWeekend, suggestTimes } from '@/lib/free-time'
import { findBannerPlan } from '@/lib/check-ins'
import { findCalendarUpdate } from '@/lib/calendar'
import { asksStillWant, monthStats } from '@/lib/outcomes'
import { CheckInScreen } from '@/components/screens/CheckInScreen'
import { ConfirmScreen } from '@/components/screens/ConfirmScreen'
import { DetailsScreen } from '@/components/screens/DetailsScreen'
import { FirstRunScreen } from '@/components/screens/FirstRunScreen'
import { HomeScreen } from '@/components/screens/HomeScreen'
import { InstallShortcutScreen } from '@/components/screens/InstallShortcutScreen'
import { LockScreen } from '@/components/screens/LockScreen'
import { MomentScreen } from '@/components/screens/MomentScreen'
import { MyWeekScreen } from '@/components/screens/MyWeekScreen'
import { OnboardingBar } from '@/components/ui/OnboardingBar'
import { PlanMissingScreen } from '@/components/screens/PlanMissingScreen'
import { QuickSaveScreen } from '@/components/screens/QuickSaveScreen'
import { RescheduleScreen } from '@/components/screens/RescheduleScreen'
import { SaveScreen } from '@/components/screens/SaveScreen'
import { ScreenshotScreen } from '@/components/screens/ScreenshotScreen'
import { PrivacyScreen } from '@/components/screens/PrivacyScreen'
import { SettingsScreen } from '@/components/screens/SettingsScreen'
import { StillWantScreen } from '@/components/screens/StillWantScreen'
import { type AppState } from '@/hooks/useAppState'
import { useOnline } from '@/hooks/useOnline'
import { useSettings } from '@/hooks/useSettings'
import { formatPlanTime, linkNoun, planLabel } from '@/lib/plans'

// The current screen. Anything a view can't show (no plan to fill in, say) falls back to Home.
export function AppViews({ app }: { app: AppState }) {
  const { settings } = useSettings()
  const online = useOnline()
  const {
    mode,
    enterDemo,
    finishFirstRun,
    view,
    setView,
    weekFrom,
    now,
    say,
    plans,
    updatePlan,
    commitments,
    changeWeek,
    removeCommitment,
    weekClash,
    answerWeekClash,
    calendarOn,
    addToCalendar,
    dismissCalendarUpdate,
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
    selectedPlan,
    openWeek,
    goHome,
    openPlan,
    resolvePlan,
    answerCheckIn,
    pushPlan,
    planId,
    deleteAllData,
    resetDemo,
    exitDemo,
    typeDetails,
    typingDetails,
    privacyFrom,
    privacySection,
    openPrivacy,
    showTip,
    dismissTip,
    onboarding,
    setOnboarding,
    onboard,
    storageFull,
    removePictures,
    readNow,
    readingLater,
  } = app
  switch (view) {
    case 'first-run':
      return (
        <FirstRunScreen
          onSetUpWeek={() => {
            finishFirstRun()
            onboard(2)
          }}
          onSkip={() => {
            finishFirstRun()
            onboard(null)
          }}
          onTryDemo={enterDemo}
          onInstallShortcut={() => setView('install-shortcut')}
        />
      )
    case 'plan-link':
      return <div className="screen" aria-busy="true" />
    case 'plan-missing':
      return <PlanMissingScreen onHome={goHome} onWeek={openWeek} />
    case 'settings':
      return (
        <SettingsScreen
          onBack={() => setView('home')}
          onWeek={openWeek}
          onTryDemo={mode === 'real' ? enterDemo : undefined}
          onDeleteAll={mode === 'real' ? deleteAllData : undefined}
          onResetDemo={mode === 'demo' ? resetDemo : undefined}
          onPrivacy={() => openPrivacy()}
        />
      )
    case 'privacy':
      return (
        <PrivacyScreen
          onBack={() => setView(privacyFrom === 'privacy' ? 'home' : privacyFrom)}
          onWeek={openWeek}
          section={privacySection}
        />
      )
    case 'install-shortcut':
      return <InstallShortcutScreen onBack={goHome} onWeek={openWeek} />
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
          onboarding={
            onboarding === 2 && (
              <OnboardingBar
                step={2}
                action={commitments.length ? 'Next' : 'Skip'}
                onAction={() => onboard(3)}
              />
            )
          }
        />
      )
    case 'save':
      return (
        <SaveScreen
          initialLink={reelUrl}
          onContinue={(link) => {
            setOnboarding(null)
            setReelUrl(link)
            setView('quick-save')
          }}
          onBack={() => {
            setReelUrl('')
            if (onboarding === 3) onboard(2)
            else setView('home')
          }}
          onWeek={openWeek}
          onboarding={onboarding === 3 && <OnboardingBar step={3} onAction={() => onboard(null)} />}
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
          onTypeDetails={typeDetails}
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
          onPrivacy={() => openPrivacy()}
          onBack={readingLater ? goHome : undefined}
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
          typing={typingDetails}
          screenshotPreview={screenshotPreview}
          noun={linkNoun(detailsPlan)}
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
              say(`Kept ${planLabel(selectedPlan)}.`)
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
  const banner = mode === 'real' ? findBannerPlan(plans, now, settings.checkInLead) : undefined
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
      onInstallShortcut={() => setView('install-shortcut')}
      onSettings={() => setView('settings')}
      onReadNow={online && settings.readScreenshots ? readNow : undefined}
      onRemovePictures={storageFull ? removePictures : undefined}
      homeScreenTip={
        showTip
          ? {
              onMore: () => {
                dismissTip()
                openPrivacy('storage')
              },
              onDismiss: dismissTip,
            }
          : undefined
      }
    />
  )
}
