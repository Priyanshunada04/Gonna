import { Header } from '@/components/ui/Header'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'

// /plan/<id> for a plan this browser doesn't have: plans stay on the phone and browser they
// were saved on, so a calendar link opened anywhere else can't find it.
export function PlanMissingScreen({ onHome, onWeek }: { onHome: () => void; onWeek: () => void }) {
  return (
    <div className="screen">
      <StatusBar />
      <Header onWeek={onWeek} />
      <main className="content plan-missing-content">
        <h1>This plan isn’t on this phone.</h1>
        <p className="intro">
          Gonna keeps your plans only on the phone and browser you saved them on, so its link
          opens the plan only there.
        </p>
        <PrimaryButton onClick={onHome}>Go to Home</PrimaryButton>
      </main>
    </div>
  )
}
