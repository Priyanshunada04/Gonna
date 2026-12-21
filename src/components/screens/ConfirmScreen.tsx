import { useState } from 'react'
import Image from 'next/image'
import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { type View } from '@/lib/plans'
import {
  type EditableExtraction,
  type ExtractedKey,
  extractionKeys,
  type ReelExtraction,
} from '@/lib/reel-extraction'

export function ConfirmScreen({
  onSave,
  navigate,
  extraction,
  analysisFailed,
  typing = false,
  screenshotPreview,
  onWeek,
}: {
  onWeek: () => void
  onSave: (values: EditableExtraction) => void
  navigate: (view: View) => void
  extraction: ReelExtraction
  analysisFailed: boolean
  // AI reading off (Settings): typed from scratch; nothing was read.
  typing?: boolean
  screenshotPreview: string
}) {
  const [values, setValues] = useState<EditableExtraction>(
    Object.fromEntries(
      extractionKeys.map((key) => {
        const value = extraction[key].value
        // `type` arrives as a lowercase category ("bakery"); show it like the other plans.
        return [key, key === 'type' && value ? value[0].toUpperCase() + value.slice(1) : value]
      }),
    ) as EditableExtraction,
  )
  const labels: Record<ExtractedKey, string> = {
    name: 'Name',
    type: 'Type',
    area: 'Area',
    hours: 'Hours',
    cost: 'Cost',
    dates: 'Dates',
  }
  return (
    <div className="screen">
      <StatusBar />
      <Header
        title={typing ? 'Add details' : 'Check the details'}
        onBack={() => navigate(typing ? 'details' : 'add-screenshot')}
        onWeek={onWeek}
      />
      <main className="content confirm-content">
        {analysisFailed && (
          <div className="analysis-error" role="alert">
            I couldn&apos;t read this one. Fill in the name and save anyway.
          </div>
        )}
        <div className="reel-preview">
          {screenshotPreview ? (
            <Image
              src={screenshotPreview}
              alt="Uploaded reel screenshot"
              fill
              sizes="350px"
              unoptimized
            />
          ) : (
            <span className="reel-preview-empty">
              <Icon name="link" size={30} />
            </span>
          )}
          <div className="reel-overlay">
            <span>{values.name || 'YOUR SAVED REEL'}</span>
            <b>
              {values.area ||
                (typing ? 'Add what you know below' : 'Add the missing details below')}
            </b>
          </div>
          <span className="reel-badge">REEL</span>
        </div>
        <section className="facts">
          {extractionKeys.map((key) => {
            const found = Boolean(extraction[key].value)
            const missing = typing ? 'Optional.' : 'Not found. Add it or skip.'
            const lowConfidence = found && extraction[key].confidence < 0.65
            return (
              <label
                className={`fact-row ${found || typing ? '' : 'missing'} ${lowConfidence ? 'low-confidence' : ''}`}
                key={key}
              >
                <span>{labels[key]}</span>
                <input
                  value={values[key]}
                  onChange={(event) => setValues({ ...values, [key]: event.target.value })}
                  placeholder={`Add ${labels[key].toLowerCase()}`}
                  aria-label={labels[key]}
                />
                {found ? (
                  <small>
                    {lowConfidence && <i aria-label="Low confidence" title="Low confidence" />}
                    Source: “{extraction[key].source}”
                  </small>
                ) : (
                  <small>{missing}</small>
                )}
              </label>
            )
          })}
        </section>
        <PrimaryButton onClick={() => onSave(values)} icon="check">
          Save details
        </PrimaryButton>
      </main>
    </div>
  )
}
