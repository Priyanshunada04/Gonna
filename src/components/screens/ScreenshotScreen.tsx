import { type ChangeEvent, useState } from 'react'
import Image from 'next/image'
import { describeReelLink } from '@/lib/reel-link'
import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { type Plan, type View } from '@/lib/plans'
import { useAiRequest } from '@/hooks/useAiRequest'
import {
  type AiFailure,
  offlineMessage,
  readNothing,
  screenshotFailureMessage,
} from '@/lib/ai-failure'
import { analyzeReelURL, emptyExtraction, type ReelExtraction } from '@/lib/reel-extraction'
import { makeScreenshotThumbnail, prepareScreenshotUpload } from '@/lib/screenshot'

// Optional, after the plan is saved: a screenshot Gonna reads to fill in the details. If the
// read can't finish (offline, too many tries, unreadable, AI down or slow), it says why and
// offers "Try again" (when that could help) and "Name it myself".
export function ScreenshotScreen({
  navigate,
  plan,
  onAnalyzed,
  onWeek,
  onPrivacy,
  onBack = () => navigate('details'),
}: {
  navigate: (view: View) => void
  // "Read now" on Home comes back to Home instead of the Saved step.
  onBack?: () => void
  plan: Plan
  onWeek: () => void
  // The privacy note: what's sent and kept.
  onPrivacy: () => void
  onAnalyzed: (result: ReelExtraction, failed: boolean, preview: string, thumbnail: string) => void
}) {
  const [screenshot, setScreenshot] = useState<File | null>(null)
  const [preview, setPreview] = useState('')
  const { online, reading, slow, send } = useAiRequest()
  const [failure, setFailure] = useState<AiFailure | null>(null)

  const addScreenshot = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    setScreenshot(file)
    setFailure(null)
    const reader = new FileReader()
    reader.onload = () => setPreview(typeof reader.result === 'string' ? reader.result : '')
    reader.readAsDataURL(file)
  }

  const read = async () => {
    if (!screenshot || reading) return
    setFailure(null)
    // Made alongside the upload; never throws, so it can't affect the analysis.
    const thumbnail = makeScreenshotThumbnail(screenshot)
    const formData = new FormData()
    try {
      formData.append('image', await prepareScreenshotUpload(screenshot))
    } catch {
      return setFailure({ kind: 'unreadable' })
    }
    const sent = await send(analyzeReelURL, { method: 'POST', body: formData })
    if ('failure' in sent) return setFailure(sent.failure)
    const result = (await sent.response.json().catch(() => null)) as ReelExtraction | null
    if (!result) return setFailure({ kind: 'down' })
    if (readNothing(result)) return setFailure({ kind: 'unreadable' })
    onAnalyzed(result, false, preview, await thumbnail)
    navigate('confirm')
  }

  // The details form with nothing read (the screenshot is still kept as the plan's picture).
  const nameItMyself = async () => {
    const thumbnail = screenshot ? await makeScreenshotThumbnail(screenshot) : ''
    onAnalyzed(emptyExtraction(), true, preview, thumbnail)
    navigate('confirm')
  }
  const hint = !screenshot ? 'Add a screenshot to continue.' : !online ? offlineMessage : ''
  return (
    <div className="screen">
      <StatusBar />
      <Header title="Add details" onBack={onBack} onWeek={onWeek} />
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
        {slow && (
          <p className="button-hint" role="status">
            Taking longer than usual…
          </p>
        )}
        {failure && !reading && (
          <div className="analysis-error ai-failure" role="alert">
            <p>{screenshotFailureMessage(failure)}</p>
            <div className="ai-failure-actions">
              {failure.kind === 'down' && (
                <button type="button" className="outline-btn" onClick={read}>
                  Try again
                </button>
              )}
              <button type="button" className="text-link" onClick={nameItMyself}>
                Name it myself
              </button>
            </div>
          </div>
        )}
        <div className="action-stack">
          <PrimaryButton
            onClick={read}
            disabled={!screenshot || reading || !online}
            describedBy={hint ? 'screenshot-hint' : undefined}
          >
            {reading ? 'Reading your reel…' : 'Continue'}
          </PrimaryButton>
          {hint && (
            <p className="button-hint" id="screenshot-hint">
              {hint}
            </p>
          )}
        </div>
      </main>
    </div>
  )
}
