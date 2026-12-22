import { type ReactNode, useState } from 'react'
import { parseReelLink } from '@/lib/reel-link'
import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'

// The one way into saving: a reel link, from /save?u= or pasted here. Continue goes to
// the same "When do you want to go?" screen either way.
export function SaveScreen({
  initialLink,
  onContinue,
  onBack,
  onWeek,
  onboarding,
}: {
  initialLink: string
  onContinue: (reelUrl: string) => void
  onBack: () => void
  onWeek: () => void
  // Step 3 of the first run: its OnboardingBar, over the link field.
  onboarding?: ReactNode
}) {
  const [link, setLink] = useState(initialLink)
  const [pasteFailed, setPasteFailed] = useState(false)
  const reelUrl = parseReelLink(link)
  const showInvalid = link.trim() !== '' && !reelUrl
  const note = pasteFailed
    ? 'Couldn’t read the clipboard. Paste the link into the field instead.'
    : showInvalid
      ? 'That isn’t a link yet. In Instagram, tap Share → Copy link, then Paste.'
      : ''

  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText()
      setLink(text.trim())
      setPasteFailed(false)
    } catch {
      setPasteFailed(true)
    }
  }

  return (
    <div className="screen">
      <StatusBar />
      <Header title="Save a reel" onBack={onBack} onWeek={onWeek} />
      <main className="content save-content">
        {onboarding}
        <div>
          <h1>Turn a save into a plan.</h1>
          <p className="intro">Paste the reel link from Instagram (Share → Copy link).</p>
        </div>
        <form
          className="field-group"
          onSubmit={(event) => {
            event.preventDefault()
            if (reelUrl) onContinue(reelUrl)
          }}
        >
          <label htmlFor="reel-link">Reel link</label>
          <div className={`link-field ${showInvalid ? 'invalid' : ''} ${reelUrl ? 'valid' : ''}`}>
            <Icon name={reelUrl ? 'check' : 'link'} size={18} />
            <input
              id="reel-link"
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="instagram.com/reel/…"
              value={link}
              onChange={(event) => {
                setLink(event.target.value)
                setPasteFailed(false)
              }}
              aria-invalid={showInvalid}
              aria-describedby="reel-link-note"
            />
            <button type="button" className="paste-btn" onClick={paste}>
              Paste
            </button>
          </div>
          <small id="reel-link-note" className="field-note" aria-live="polite">
            {note}
          </small>
        </form>
        <div className="privacy-note">
          <span>
            <Icon name="check" size={15} />
          </span>
          <p>Your Instagram login is never needed. Gonna only reads what you share.</p>
        </div>
        <div className="action-stack">
          <PrimaryButton
            onClick={() => reelUrl && onContinue(reelUrl)}
            disabled={!reelUrl}
            describedBy={reelUrl ? undefined : 'continue-hint'}
          >
            Continue
          </PrimaryButton>
          {!reelUrl && (
            <p className="button-hint" id="continue-hint">
              Paste a reel link to continue.
            </p>
          )}
        </div>
      </main>
    </div>
  )
}
