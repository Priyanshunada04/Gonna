import { useState } from 'react'
import { type Suggestion } from '@/lib/free-time'
import { Header } from '@/components/ui/Header'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { ReelLinkCard } from '@/components/ui/ReelLinkCard'
import { StatusBar } from '@/components/ui/StatusBar'
import { type WhenKey, WhenPicker } from '@/components/ui/WhenPicker'
import { type WhenChoice } from '@/lib/plans'

export function QuickSaveScreen({
  now,
  reelUrl,
  suggestions,
  weekend,
  onSave,
  onBack,
  onWeek,
}: {
  now: string
  reelUrl: string
  suggestions: Suggestion[]
  weekend: Suggestion | null
  onSave: (choice: WhenChoice) => void
  onBack: () => void
  onWeek: () => void
}) {
  const [selected, setSelected] = useState<WhenKey>(
    suggestions.length ? 0 : weekend ? 'weekend' : 'someday',
  )
  const save = () => {
    const chosen =
      selected === 'weekend' ? weekend : typeof selected === 'number' ? suggestions[selected] : null
    onSave(chosen ? { when: chosen.when, freeUntil: chosen.freeUntil } : { when: null })
  }
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header title="Save a reel" onBack={onBack} onWeek={onWeek} />
      <main className="content quick-save-content">
        <ReelLinkCard href={reelUrl} />
        <section className="when-section">
          <span className="step-label">MAKE IT REAL</span>
          <h1>When do you want to go?</h1>
          <p className="intro">Pick a time now. Details can come later, or not at all.</p>
          <WhenPicker
            suggestions={suggestions}
            weekend={weekend}
            selected={selected}
            onSelect={setSelected}
          />
        </section>
        <PrimaryButton onClick={save} icon="check">
          Save the plan
        </PrimaryButton>
      </main>
    </div>
  )
}
