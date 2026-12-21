import { type ChangeEvent, useState } from 'react'
import Image from 'next/image'
import { describeReelLink } from '@/lib/reel-link'
import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { type Plan, type View } from '@/lib/plans'
import { analyzeReelURL, emptyExtraction, type ReelExtraction } from '@/lib/reel-extraction'
import { makeScreenshotThumbnail, prepareScreenshotUpload } from '@/lib/screenshot'

// Optional, after the plan is saved: a screenshot Gonna reads to fill in the details.
export function ScreenshotScreen({
  navigate,
  plan,
  onAnalyzed,
  onWeek,
  onPrivacy,
}: {
  navigate: (view: View) => void
  plan: Plan
  onWeek: () => void
  // The privacy note: what's sent and kept.
  onPrivacy: () => void
  onAnalyzed: (result: ReelExtraction, failed: boolean, preview: string, thumbnail: string) => void
}) {
  const [screenshot, setScreenshot] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const [reading, setReading] = useState(false)

  const addScreenshot = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setScreenshot(file)
    const reader = new FileReader()
    reader.onload = () => setPreview(typeof reader.result === 'string' ? reader.result : '')
    reader.readAsDataURL(file)
  }

  const read = async () => {
    if (!screenshot) return
    setReading(true)
    // Made alongside the upload; never throws, so it can't affect the analysis.
    const thumbnail = makeScreenshotThumbnail(screenshot)
    try {
      const formData = new FormData()
      formData.append('image', await prepareScreenshotUpload(screenshot))
      const response = await fetch(analyzeReelURL, {
        method: 'POST',
        body: formData,
      })
      if (!response.ok) throw new Error('analysis failed')
      const result = (await response.json()) as ReelExtraction
      onAnalyzed(result, false, preview, await thumbnail)
    } catch {
      onAnalyzed(emptyExtraction(), true, preview, await thumbnail)
    }
    navigate('confirm')
  }
  return (
    <div className="screen">
      <StatusBar />
      <Header title="Add details" onBack={() => navigate('details')} onWeek={onWeek} />
      <main className="content save-content">
        <div>
          <h1>Let Gonna fill in the details.</h1>
          <p className="intro">
            Add a screenshot of the reel. You’ll check everything before it’s added.
          </p>
          <button type="button" className="text-link privacy-link" onClick={onPrivacy}>
            What’s sent and kept
          </button>
        </div>
        <div className="field-group">
          <label>Reel link</label>
          <div className="link-chip">
            <Icon name="link" size={18} />
            <span>{describeReelLink(plan.reelUrl).label}</span>
            <Icon name="check" size={17} />
          </div>
        </div>
        <label className={`upload-area ${screenshot ? 'has-screenshot' : ''}`}>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={addScreenshot}
            disabled={reading}
          />
          <span className="upload-icon">
            <Icon name={screenshot ? 'check' : 'upload'} size={25} />
          </span>
          <b>{screenshot ? 'Screenshot added' : 'Add a screenshot of the reel'}</b>
          <small>{screenshot ? 'Tap to replace' : 'So Gonna can read what’s in the reel.'}</small>
          {preview && (
            <Image
              className="upload-thumb"
              src={preview}
              alt="Selected reel screenshot"
              width={78}
              height={58}
              unoptimized
            />
          )}
        </label>
        {reading && (
          <span className="progress" role="progressbar" aria-label="Reading your reel">
            <i />
          </span>
        )}
        <div className="action-stack">
          <PrimaryButton
            onClick={read}
            disabled={!screenshot || reading}
            describedBy={screenshot ? undefined : 'screenshot-hint'}
          >
            {reading ? 'Reading your reel…' : 'Continue'}
          </PrimaryButton>
          {!screenshot && (
            <p className="button-hint" id="screenshot-hint">
              Add a screenshot to continue.
            </p>
          )}
        </div>
      </main>
    </div>
  )
}
