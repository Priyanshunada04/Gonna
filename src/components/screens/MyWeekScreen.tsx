import { type ReactNode, useRef, useState } from 'react'
import { datePart } from '@/lib/free-time'
import {
  applyWeekReply,
  checkWeekReply,
  type CurrentWeekItem,
  maxWeekTextLength,
  needsAnswer,
  type WeekReply,
} from '@/lib/parse-week'
import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { PrimaryButton } from '@/components/ui/PrimaryButton'
import { StatusBar } from '@/components/ui/StatusBar'
import { WeekClashCard, type WeekClashView } from '@/components/ui/WeekClashCard'
import { WeekGrid } from '@/components/ui/WeekGrid'
import { useAiRequest } from '@/hooks/useAiRequest'
import { useSpeechInput } from '@/hooks/useSpeechInput'
import { type AiFailure, offlineMessage, weekFailureMessage } from '@/lib/ai-failure'
import { type Commitment, parseLocal, newId } from '@/lib/plans'
import {
  describeCommitment,
  fromWeekItem,
  isUpcoming,
  kindOf,
  parseWeekURL,
  toWeekItem,
} from '@/lib/week'
import { useClock } from '@/hooks/useClock'

export type WeekDraft = { reply: WeekReply; base: CurrentWeekItem[]; idPrefix: string }

export function MyWeekScreen({
  commitments,
  onApply,
  onRemove,
  onAdd,
  clash,
  onMoveClash,
  onKeepClash,
  onBack,
  onboarding,
}: {
  commitments: Commitment[]
  // "Looks right" on what parse-week heard.
  onApply: (value: Commitment[]) => void
  onRemove: (item: Commitment) => void
  onAdd: (item: Commitment) => void
  clash: WeekClashView | null
  onMoveClash: () => void
  onKeepClash: () => void
  onBack: () => void
  // Step 2 of the first run: its OnboardingBar, over the week.
  onboarding?: ReactNode
}) {
  const { now } = useClock()
  const today = datePart(now)
  const [text, setText] = useState('')
  // The week read: offline, 45 s timeout, "slow" after 15 s (useAiRequest).
  const { online, reading, slow, send } = useAiRequest()
  const [failure, setFailure] = useState<AiFailure | null>(null)
  // "or type it instead" was tapped.
  const [typing, setTyping] = useState(false)
  const [draft, setDraft] = useState<WeekDraft | null>(null)
  const [answerIndex, setAnswerIndex] = useState<number | null>(null)
  const textBox = useRef<HTMLTextAreaElement>(null)
  const speech = useSpeechInput((words) =>
    setText((value) =>
      [value.trimEnd(), words].filter(Boolean).join(' ').slice(0, maxWeekTextLength),
    ),
  )
  // Voice first wherever it works; until the page has loaded, assume it does.
  const voice = speech.supported !== false && !speech.blocked
  // The text box: when there's no voice, when asked for, or to edit what was heard.
  const showText = !voice || typing || (!speech.listening && text !== '')
  const upcoming = commitments.filter((item) => isUpcoming(item, today))
  const hint = upcoming.length
    ? 'Tell me what changed, e.g. Midterm Thursday 2–\u20604'
    : 'e.g. Gym Mon, Wed, Fri 7–8 AM, bio lecture 10 to 11:30, library shift 2 to 6…'
  const voiceStatus = reading
    ? 'Reading your week…'
    : speech.listening
      ? speech.ready
        ? 'Listening… tap to stop'
        : 'Getting the mic ready…'
      : 'Tap to talk'
  const readHint = reading
    ? ''
    : !online
      ? offlineMessage
      : speech.listening
        ? 'Tap stop to check what I heard first.'
        : !text.trim()
          ? voice
            ? 'Say or type your week first.'
            : 'Type your week first.'
          : ''

  const typeInstead = () => {
    setTyping(true)
    // After the box renders.
    setTimeout(() => textBox.current?.focus())
  }

  const addCommitment = () =>
    onAdd({
      id: newId('commitment'),
      title: 'Study block',
      days: [parseLocal(now).getDay()],
      start: '16:00',
      end: '17:00',
      kind: 'class',
    })

  const read = async () => {
    const request = { text: text.trim(), today, current: commitments.map(toWeekItem) }
    if (!request.text || reading || speech.listening) return
    setFailure(null)
    const sent = await send(parseWeekURL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    })
    if ('failure' in sent) return setFailure(sent.failure)
    // The server has checked it; checking again keeps a malformed reply off the screen.
    const reply = checkWeekReply(await sent.response.json().catch(() => null), request)
    if (!reply) return setFailure({ kind: 'down' })
    setDraft({ reply, base: request.current, idPrefix: newId('week') })
    setAnswerIndex(null)
  }

  if (draft) {
    const { reply, base, idPrefix } = draft
    const question = reply.question
    const answer = question && answerIndex !== null ? question.answers[answerIndex] : null
    const preview = applyWeekReply(base, reply, answer, idPrefix)
    const waiting = needsAnswer(reply) && !answer
    // In an update: "New" or "Changed" (only once it really differs, not just asked about).
    const tag = (item: CurrentWeekItem) => {
      if (reply.mode !== 'update') return null
      const before = base.find(({ id }) => id === item.id)
      if (!before) return 'New'
      return JSON.stringify(before) === JSON.stringify(item) ? null : 'Changed'
    }
    // Separate keys, so switching between the draft and the week starts at the top.
    return (
      <div className="screen" key="week-draft">
        <StatusBar />
        <Header title="My week" onBack={() => setDraft(null)} />
        <main className="content week-content week-draft">
          <div>
            <h1>Here’s what I heard.</h1>
            <p className="intro">
              {reply.mode === 'replace'
                ? 'Your usual week, from what you said. You can fix anything next.'
                : 'Only what you changed. Everything else stays as it was.'}
            </p>
          </div>
          <WeekGrid items={preview.week} changed={preview.changed} today={today} />
          {question && (
            <div className="clarify-card">
              <div className="spark-icon" aria-hidden="true">
                <Icon name="spark" />
              </div>
              <div>
                <span className="mini-label">ONE QUICK QUESTION</span>
                <h3 id="week-question">{question.text}</h3>
              </div>
              <div className="chip-row wrap" role="group" aria-labelledby="week-question">
                {question.answers.map((item, index) => (
                  <button
                    key={item.label}
                    className={`chip ${answerIndex === index ? 'selected' : ''}`}
                    aria-pressed={answerIndex === index}
                    onClick={() => setAnswerIndex(answerIndex === index ? null : index)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="week-summary draft-summary">
            {preview.week
              .filter((item) => isUpcoming(item, today))
              .map((item) => (
                <article
                  className={`commitment-row ${preview.changed.has(item.id) ? 'is-changed' : ''}`}
                  key={item.id}
                >
                  <span className={`commitment-mark ${kindOf(item.type)}`} />
                  <div>
                    <b>{item.title}</b>
                    <small>{describeCommitment(item, today)}</small>
                  </div>
                  {tag(item) && <em>{tag(item)}</em>}
                </article>
              ))}
          </div>
          {preview.removed.length > 0 && (
            <p className="removed-note">
              Removing {preview.removed.map((item) => item.title).join(', ')}.
            </p>
          )}
          <div className="choice-stack">
            <PrimaryButton
              disabled={waiting}
              describedBy={waiting ? 'answer-first' : undefined}
              onClick={() => {
                onApply(preview.week.map(fromWeekItem))
                setDraft(null)
                setText('')
                setTyping(false)
              }}
            >
              Looks right
            </PrimaryButton>
            {waiting && (
              <p className="button-hint answer-first" id="answer-first">
                Pick an answer first.
              </p>
            )}
            <button className="outline-btn" onClick={() => setDraft(null)}>
              Start over
            </button>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="screen" key="week">
      <StatusBar />
      <Header title="My week" onBack={onBack} />
      <main className="content my-week-content">
        {onboarding}
        {clash && <WeekClashCard clash={clash} onMove={onMoveClash} onKeep={onKeepClash} />}
        <div className="week-intro">
          <span className="step-label">YOUR USUAL RHYTHM</span>
          <h1>Make space for the things you saved.</h1>
          <p className="intro">Tell me your week, the way you’d say it to a friend.</p>
        </div>
        <form
          className="week-tell"
          onSubmit={(event) => {
            event.preventDefault()
            read()
          }}
        >
          {voice ? (
            <div className="voice-stage">
              <button
                type="button"
                className={`mic-button ${speech.listening ? 'is-listening' : ''}`}
                onClick={speech.listening ? speech.stop : speech.start}
                aria-label={speech.listening ? 'Stop listening' : 'Start talking'}
                aria-describedby="week-hint"
                disabled={reading}
              >
                <Icon name="mic" size={32} />
              </button>
              <p className="voice-status" aria-live="polite">
                {voiceStatus}
              </p>
              <p className="voice-hint" id="week-hint" hidden={speech.listening}>
                {hint}
              </p>
            </div>
          ) : (
            <p className="voice-fallback">Voice isn’t available here. Type your week instead.</p>
          )}
          {speech.listening && (
            <div className="transcript-box">
              <span className="transcript-label" id="transcript-label">
                What I heard
              </span>
              <p aria-live="polite" aria-labelledby="transcript-label">
                {text}
                {text && speech.interim ? ' ' : ''}
                <span className="interim" aria-hidden="true">
                  {speech.interim}
                </span>
                {!text && !speech.interim && (
                  <span className="transcript-empty">
                    {speech.ready ? 'Start talking…' : 'One moment…'}
                  </span>
                )}
              </p>
              <button type="button" className="outline-btn" onClick={speech.stop}>
                Stop
              </button>
            </div>
          )}
          {showText && !speech.listening && (
            <div className="field-group">
              <label htmlFor="week-text">
                {!voice || typing ? 'Your week, in your words' : 'Check what I heard, then send it'}
              </label>
              {!voice && (
                <p className="field-help" id="week-hint">
                  {hint}
                </p>
              )}
              <textarea
                id="week-text"
                ref={textBox}
                rows={4}
                maxLength={maxWeekTextLength}
                value={text}
                onChange={(event) => {
                  setText(event.target.value)
                  setFailure(null)
                }}
                aria-describedby="week-hint week-text-note"
                readOnly={reading}
              />
            </div>
          )}
          {voice && !showText && !speech.listening && (
            <button type="button" className="text-link" onClick={typeInstead}>
              or type it instead
            </button>
          )}
          <small id="week-text-note" className="field-note" aria-live="polite">
            {failure ? weekFailureMessage(failure) : ''}
          </small>
          <div className="action-stack">
            <PrimaryButton
              disabled={!text.trim() || reading || speech.listening || !online}
              describedBy={readHint ? 'read-hint' : undefined}
            >
              {slow
                ? 'Taking longer than usual…'
                : reading
                  ? 'Reading your week…'
                  : failure?.kind === 'down'
                    ? 'Try again'
                    : 'Read my week'}
            </PrimaryButton>
            {readHint && (
              <p className="button-hint" id="read-hint">
                {readHint}
              </p>
            )}
          </div>
        </form>
        <section className="week-list" aria-labelledby="week-list-title">
          <h2 id="week-list-title">Your week</h2>
          <div className="week-summary">
            {upcoming.map((item) => (
              <article className="commitment-row" key={item.id}>
                <span className={`commitment-mark ${item.kind}`} />
                <div>
                  <b>{item.title}</b>
                  <small>{describeCommitment(item, today)}</small>
                </div>
                <button
                  type="button"
                  className="remove-btn"
                  onClick={() => onRemove(item)}
                  aria-label={`Remove ${item.title}`}
                >
                  Remove
                </button>
              </article>
            ))}
            {!upcoming.length && <p className="empty-note">Nothing in your week yet.</p>}
          </div>
          <button className="outline-btn" onClick={addCommitment}>
            Add a study block today
          </button>
        </section>
      </main>
    </div>
  )
}
