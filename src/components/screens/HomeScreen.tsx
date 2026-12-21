import { monthStats } from '@/lib/outcomes'
import { CalendarUpdateCard } from '@/components/ui/CalendarUpdateCard'
import { DueBanner } from '@/components/ui/DueBanner'
import { HomeScreenTip } from '@/components/ui/HomeScreenTip'
import { Header } from '@/components/ui/Header'
import { PlanRow } from '@/components/ui/PlanRow'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StorageFullCard } from '@/components/ui/StorageFullCard'
import { StatusBar } from '@/components/ui/StatusBar'
import {
  formatDay,
  formatPlanTime,
  parseLocal,
  type Plan,
  planLabel,
  planMeta,
  type View,
} from '@/lib/plans'
import { useClock } from '@/hooks/useClock'
import { fromReelApp } from '@/lib/reel-link'
import { shortcutAvailable } from '@/lib/shortcut'

export function HomeScreen({
  plans,
  openPlan,
  navigate,
  onWeek,
  name,
  banner,
  onDismissBanner,
  calendarUpdate,
  onAddNewTime,
  onDismissCalendarUpdate,
  onInstallShortcut,
  onSettings,
  homeScreenTip,
  onReadNow,
  onRemovePictures,
}: {
  plans: Plan[]
  openPlan: (id: string) => void
  navigate: (view: View) => void
  onWeek: () => void
  // The greeting's name; real mode leaves it out ("Good morning.").
  name?: string
  // Real mode: the plan due now, shown as a banner above everything else.
  banner?: Plan & { when: string }
  onDismissBanner?: () => void
  // Real mode: a plan added to the calendar that has moved since (findCalendarUpdate).
  calendarUpdate?: Plan & { when: string }
  onAddNewTime?: () => void
  onDismissCalendarUpdate?: () => void
  // Shown only once the Shortcut's iCloud link is set (src/lib/shortcut.ts).
  onInstallShortcut?: () => void
  onSettings: () => void
  // iPhone Safari, once, after the first plan (useHomeScreenTip).
  homeScreenTip?: { onMore: () => void; onDismiss: () => void }
  // Online with AI reading on: "Read now" for plans saved offline.
  onReadNow?: (id: string) => void
  // Storage full: the plans couldn't be saved (StorageFullCard).
  onRemovePictures?: () => void
}) {
  const { now } = useClock()
  const planned = plans.filter((plan) => plan.outcome === 'planned')
  const activePlans = planned
    .filter((plan): plan is Plan & { when: string } => !!plan.when)
    .sort((a, b) => a.when.localeCompare(b.when))
  // No date: no check-in, no notification. They wait here until given a time.
  const somedayPlans = planned.filter((plan) => !plan.when)
  // Only real outcomes recorded this month (by the demo clock). Nothing seeded.
  const stats = monthStats(plans, now)
  const hour = parseLocal(now).getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const row = (plan: Plan) => (
    <div className="plan-row-wrap" key={plan.id}>
      <PlanRow
        image={plan.image}
        title={planLabel(plan)}
        meta={planMeta(plan)}
        time={plan.when ? formatPlanTime(plan.when) : undefined}
        onClick={() => openPlan(plan.id)}
      />
      {onReadNow && plan.savedOffline && fromReelApp(plan.reelUrl) && (
        <p className="read-later">
          Not read yet ·{' '}
          <button type="button" className="text-link" onClick={() => onReadNow(plan.id)}>
            Read now
          </button>
        </p>
      )}
    </div>
  )
  return (
    <div className="screen">
      <StatusBar />
      <Header onWeek={onWeek} onSettings={onSettings} />
      <main className="content home-content has-bottom-action">
        <div className="home-title">
          <p>{formatDay(now)}</p>
          <h1>{name ? `${greeting}, ${name}.` : `${greeting}.`}</h1>
        </div>
        {banner && (
          <DueBanner
            plan={banner}
            onOpen={() => openPlan(banner.id)}
            onDismiss={() => onDismissBanner?.()}
          />
        )}
        {onRemovePictures && <StorageFullCard onRemovePictures={onRemovePictures} />}
        {homeScreenTip && <HomeScreenTip {...homeScreenTip} />}
        {calendarUpdate && (
          <CalendarUpdateCard
            plan={calendarUpdate}
            onAdd={() => onAddNewTime?.()}
            onDismiss={() => onDismissCalendarUpdate?.()}
          />
        )}
        <section className="coming-up">
          <div className="section-heading">
            <h2>Coming up</h2>
            <span>
              {activePlans.length} {activePlans.length === 1 ? 'plan' : 'plans'}
            </span>
          </div>
          {activePlans.map(row)}
          {!activePlans.length && (
            <p className="empty-note">Nothing waiting. Save something worth doing.</p>
          )}
        </section>
        {somedayPlans.length > 0 && (
          <section className="coming-up someday">
            <div className="section-heading">
              <h2>Someday</h2>
              <span>No date yet</span>
            </div>
            {somedayPlans.map(row)}
          </section>
        )}
        <div className="stat-line">
          <b>This month:</b> {stats.resolved} resolved <span>·</span> {stats.went} went
        </div>
        {onInstallShortcut && shortcutAvailable() && (
          <button className="text-link" onClick={onInstallShortcut}>
            Save from Instagram with the iOS Shortcut
          </button>
        )}
      </main>
      <div className="bottom-action">
        <PrimaryButton onClick={() => navigate('save')} icon="plus">
          Save a reel
        </PrimaryButton>
      </div>
    </div>
  )
}
