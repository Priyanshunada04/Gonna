'use client'

import Image from 'next/image'
import { useEffect, useState, type ChangeEvent, type ReactNode } from 'react'

const bakeryImage =
  'https://images.unsplash.com/photo-1548538931-b47653628cdc?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=85&w=1200'
const museumImage =
  'https://images.unsplash.com/photo-1784588546615-23063accd909?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=82&w=500'
const trailImage =
  'https://images.unsplash.com/photo-1704243439933-df9281fb0e80?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=82&w=500'

type Commitment = {
  id: string
  title: string
  days: number[]
  start: string
  end: string
  kind: 'class' | 'work' | 'gym'
}

type PlanOutcome = 'planned' | 'went' | 'not-this-time' | 'released'

type Plan = {
  id: string
  title: string
  type: string
  area: string
  detail: string
  when: string
  pushCount: number
  outcome: PlanOutcome
  image: string
  reelUrl: string
  savedAt: string
}

type Stats = { resolved: number; went: number; released: number }
type View = 'home' | 'week' | 'save' | 'confirm' | 'lock' | 'moment' | 'checkin'
type ExtractedKey = 'name' | 'type' | 'area' | 'hours' | 'cost' | 'dates'
type ExtractedField = { value: string; source: string; confidence: number }
type ReelExtraction = Record<ExtractedKey, ExtractedField>
type EditableExtraction = Record<ExtractedKey, string>

const extractionKeys: ExtractedKey[] = ['name', 'type', 'area', 'hours', 'cost', 'dates']
const emptyExtraction = (): ReelExtraction =>
  Object.fromEntries(
    extractionKeys.map((key) => [key, { value: '', source: '', confidence: 0 }]),
  ) as ReelExtraction

const analyzeReelURL = '/api/analyze-reel'
const uploadMaxEdge = 1600
const uploadJpegQuality = 0.85

// Downscale to at most 1600px on the long edge and re-encode as JPEG so uploads
// stay well under Vercel's 4.5 MB request body limit. Falls back to the original
// file if the browser can't decode or encode it; the server still enforces 8 MB.
async function prepareScreenshotUpload(file: File): Promise<File> {
  const objectURL = URL.createObjectURL(file)
  try {
    const image = new window.Image()
    image.decoding = 'async'
    image.src = objectURL
    await image.decode()

    const scale = Math.min(1, uploadMaxEdge / Math.max(image.naturalWidth, image.naturalHeight))
    const width = Math.max(1, Math.round(image.naturalWidth * scale))
    const height = Math.max(1, Math.round(image.naturalHeight * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d')
    if (!context) return file
    // JPEG has no alpha; paint transparent PNG/WebP areas white instead of black.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(image, 0, 0, width, height)

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', uploadJpegQuality),
    )
    if (!blob) return file
    const name = `${file.name.replace(/\.[^.]+$/, '') || 'screenshot'}.jpg`
    return new File([blob], name, { type: 'image/jpeg' })
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(objectURL)
  }
}

const seedCommitments: Commitment[] = [
  { id: 'ml', title: 'ML class', days: [1, 3], start: '10:00', end: '11:30', kind: 'class' },
  {
    id: 'library',
    title: 'Library shift',
    days: [2, 4],
    start: '14:00',
    end: '18:00',
    kind: 'work',
  },
  { id: 'gym', title: 'Gym', days: [1, 3, 5], start: '08:00', end: '09:00', kind: 'gym' },
  {
    id: 'saturday-work',
    title: 'Work',
    days: [6],
    start: '13:00',
    end: '18:00',
    kind: 'work',
  },
]

const seedPlans: Plan[] = [
  {
    id: 'sfmoma',
    title: 'SFMOMA student night',
    type: 'Event',
    area: 'SoMa',
    detail: 'Student night · Bring student ID',
    when: '2026-11-19T18:00',
    pushCount: 0,
    outcome: 'planned',
    image: museumImage,
    reelUrl: 'https://www.instagram.com/',
    savedAt: '2026-11-09T18:20',
  },
  {
    id: 'sutro',
    title: 'Mount Sutro trail',
    type: 'Outdoors',
    area: 'Inner Sunset',
    detail: 'Historic trail loop · Allow 2 hours',
    when: '2026-11-21T09:00',
    pushCount: 1,
    outcome: 'planned',
    image: trailImage,
    reelUrl: 'https://www.instagram.com/',
    savedAt: '2026-11-11T20:10',
  },
]

const seedStats: Stats = { resolved: 9, went: 6, released: 3 }
const seedNow = '2026-11-15T09:30'

function useStoredState<T>(key: string, initialValue: T) {
  const [value, setValue] = useState<T>(initialValue)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key)
      if (saved) setValue(JSON.parse(saved) as T)
    } catch {
      localStorage.removeItem(key)
    } finally {
      setLoaded(true)
    }
  }, [key])
  useEffect(() => {
    if (loaded) localStorage.setItem(key, JSON.stringify(value))
  }, [key, loaded, value])
  return [value, setValue] as const
}

const parseLocal = (value: string) => new Date(`${value}:00`)
const formatTime = (value: string | Date) =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(
    typeof value === 'string' ? parseLocal(value) : value,
  )
const formatDay = (value: string | Date) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(
    typeof value === 'string' ? parseLocal(value) : value,
  )
const formatPlanTime = (value: string) =>
  new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: undefined,
  }).format(parseLocal(value))

type IconName =
  | 'arrow'
  | 'back'
  | 'calendar'
  | 'camera'
  | 'check'
  | 'chevron'
  | 'clock'
  | 'link'
  | 'mic'
  | 'plus'
  | 'spark'
  | 'upload'

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    arrow: (
      <>
        <path d="M5 12h14" />
        <path d="m14 7 5 5-5 5" />
      </>
    ),
    back: (
      <>
        <path d="m15 18-6-6 6-6" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="3" />
        <path d="M16 3v4M8 3v4M3 10h18" />
      </>
    ),
    camera: (
      <>
        <path d="M14.5 5 13 3h-2L9.5 5H6a3 3 0 0 0-3 3v9a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3Z" />
        <circle cx="12" cy="13" r="3.5" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    chevron: <path d="m9 18 6-6-6-6" />,
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    link: (
      <>
        <path d="M10 13a5 5 0 0 0 7.1.1l2-2a5 5 0 0 0-7.1-7.1l-1.1 1.1" />
        <path d="M14 11a5 5 0 0 0-7.1-.1l-2 2A5 5 0 0 0 12 20l1.1-1.1" />
      </>
    ),
    mic: (
      <>
        <rect x="8" y="3" width="8" height="12" rx="4" />
        <path d="M5 11a7 7 0 0 0 14 0M12 18v3M9 21h6" />
      </>
    ),
    plus: (
      <>
        <path d="M12 5v14M5 12h14" />
      </>
    ),
    spark: (
      <>
        <path d="m12 2 1.6 5.4L19 9l-5.4 1.6L12 16l-1.6-5.4L5 9l5.4-1.6Z" />
        <path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7Z" />
      </>
    ),
    upload: (
      <>
        <path d="M12 16V4m0 0L7 9m5-5 5 5" />
        <path d="M5 14v5h14v-5" />
      </>
    ),
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

const screens = [
  'Set up your week',
  'Week check',
  'Home',
  'Save a reel',
  'Confirm details',
  'Notification',
  'Moment card',
  'Evening check-in',
  'Still want this?',
  'Weekly check-in',
]

function StatusBar({ dark = false, now = seedNow }: { dark?: boolean; now?: string }) {
  return (
    <div className={`status-bar ${dark ? 'status-dark' : ''}`}>
      <span>{formatTime(now)}</span>
      <div className="status-icons">
        <span className="signal" />
        <span className="wifi" />
        <span className="battery" />
      </div>
    </div>
  )
}

function Header({
  title,
  onBack,
  onAvatar,
}: {
  title?: string
  onBack?: () => void
  onAvatar?: () => void
}) {
  return (
    <header className="app-header">
      {onBack ? (
        <button className="icon-btn" onClick={onBack} aria-label="Go back">
          <Icon name="back" />
        </button>
      ) : (
        <div className="wordmark">
          gonna<span>.</span>
        </div>
      )}
      {title && <span className="header-title">{title}</span>}
      {onBack ? (
        <div className="header-spacer" />
      ) : (
        <button className="avatar" onClick={onAvatar} aria-label="Open My week">
          PN
        </button>
      )}
    </header>
  )
}

function PrimaryButton({
  children,
  onClick,
  icon,
  disabled,
}: {
  children: ReactNode
  onClick?: () => void
  icon?: IconName
  disabled?: boolean
}) {
  return (
    <button className="primary-btn" onClick={onClick} disabled={disabled}>
      {children}
      {icon && <Icon name={icon} />}
    </button>
  )
}

function MicButton({ active, onClick }: { active: boolean; onClick: () => void }) {
  return (
    <button
      className={`mic-button ${active ? 'is-listening' : ''}`}
      onClick={onClick}
      aria-label={active ? 'Stop listening' : 'Start speaking'}
    >
      <Icon name="mic" size={31} />
      {active && <span className="mic-ring" />}
    </button>
  )
}

function SetupScreen({ goTo }: { goTo: (screen: number) => void }) {
  const [listening, setListening] = useState(true)
  return (
    <div className={`screen voice-screen ${listening ? 'voice-listening' : ''}`}>
      <StatusBar />
      <Header />
      <main className="content setup-content">
        <p className="setup-tagline">Save the plan, not just the reel.</p>
        <div className="eyebrow">
          <span>01</span> A two-minute setup
        </div>
        <h1>Tell me your week, the way you’d say it to a friend.</h1>
        <p className="intro">
          We’ll turn your routine into useful moments. You can fix anything next.
        </p>
        <div className="voice-stage">
          <MicButton active={listening} onClick={() => setListening(!listening)} />
          <div className="voice-label">{listening ? 'Listening' : 'Tap to continue'}</div>
        </div>
        <div className="transcript-card">
          <div className="transcript-top">
            <span>Live transcript</span>
            <span className="live-dot">LIVE</span>
          </div>
          <p>
            “ML class Monday and Wednesday 10 to 11:30, library shift Tuesday and Thursday 2 to 6,
            gym Monday Wednesday Friday mornings...”
          </p>
        </div>
        {!listening && (
          <PrimaryButton onClick={() => goTo(1)} icon="arrow">
            Check my week
          </PrimaryButton>
        )}
      </main>
    </div>
  )
}

const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function WeekScreen({ goTo }: { goTo: (screen: number) => void }) {
  const [time, setTime] = useState('6 PM')
  return (
    <div className="screen">
      <StatusBar />
      <Header title="Your usual week" onBack={() => goTo(0)} />
      <main className="content week-content">
        <div>
          <h1>Here’s what I heard.</h1>
          <p className="intro">Enough to spot a good time, never to run your calendar.</p>
        </div>
        <div className="week-grid">
          <div className="grid-times">
            <span>8a</span>
            <span>10a</span>
            <span>2p</span>
            <span>6p</span>
          </div>
          <div className="day-columns">
            {days.map((day, index) => (
              <div className="day-column" key={`${day}-${index}`}>
                <b>{day}</b>
                {[0, 2, 4].includes(index) && <span className="event gym">Gym</span>}
                {[0, 2].includes(index) && <span className="event class">ML</span>}
                {[1, 3].includes(index) && <span className="event work">Shift</span>}
                {index === 5 && <span className="event sat">Shift</span>}
              </div>
            ))}
          </div>
        </div>
        <div className="clarify-card">
          <div className="spark-icon">
            <Icon name="spark" />
          </div>
          <div>
            <span className="mini-label">ONE QUICK QUESTION</span>
            <h3>You said “work Saturday afternoon.” What time does it end?</h3>
          </div>
          <div className="chip-row">
            {['5 PM', '6 PM', '7 PM'].map((item) => (
              <button
                key={item}
                className={`chip ${time === item ? 'selected' : ''}`}
                onClick={() => setTime(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>
        <PrimaryButton onClick={() => goTo(2)}>Looks right</PrimaryButton>
      </main>
    </div>
  )
}

function PlanRow({
  title,
  meta,
  image,
  time,
  onClick,
}: {
  title: string
  meta: string
  image: string
  time: string
  onClick: () => void
}) {
  return (
    <button className="plan-row" onClick={onClick}>
      <Image src={image} alt="" width={50} height={50} unoptimized />
      <span className="plan-copy">
        <b>{title}</b>
        <small>{meta}</small>
        <em>{time}</em>
      </span>
      <Icon name="chevron" size={18} />
    </button>
  )
}

function HomeScreen({
  now,
  plans,
  stats,
  openPlan,
  navigate,
}: {
  now: string
  plans: Plan[]
  stats: Stats
  openPlan: (id: string) => void
  navigate: (view: View) => void
}) {
  const activePlans = plans
    .filter((plan) => plan.outcome === 'planned')
    .sort((a, b) => a.when.localeCompare(b.when))
  const hour = parseLocal(now).getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onAvatar={() => navigate('week')} />
      <main className="content home-content">
        <div className="home-title">
          <p>{formatDay(now)}</p>
          <h1>{greeting}, Priyanshu.</h1>
        </div>
        <section className="coming-up">
          <div className="section-heading">
            <h2>Coming up</h2>
            <span>
              {activePlans.length} {activePlans.length === 1 ? 'plan' : 'plans'}
            </span>
          </div>
          {activePlans.map((plan) => (
            <PlanRow
              key={plan.id}
              image={plan.image}
              title={plan.title}
              meta={`${plan.type} · ${plan.area}`}
              time={formatPlanTime(plan.when)}
              onClick={() => openPlan(plan.id)}
            />
          ))}
          {!activePlans.length && (
            <p className="empty-note">Nothing waiting. Save something worth doing.</p>
          )}
        </section>
        <div className="stat-line">
          <b>This month:</b> {stats.resolved} resolved <span>·</span> {stats.went} went
        </div>
      </main>
      <div className="bottom-action">
        <PrimaryButton onClick={() => navigate('save')} icon="plus">
          Save a reel
        </PrimaryButton>
      </div>
    </div>
  )
}

function SaveScreen({
  navigate,
  now,
  onAnalyzed,
}: {
  navigate: (view: View) => void
  now: string
  onAnalyzed: (result: ReelExtraction, failed: boolean, preview: string) => void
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
    try {
      const formData = new FormData()
      formData.append('image', await prepareScreenshotUpload(screenshot))
      const response = await fetch(analyzeReelURL, {
        method: 'POST',
        body: formData,
      })
      if (!response.ok) throw new Error('analysis failed')
      const result = (await response.json()) as ReelExtraction
      onAnalyzed(result, false, preview)
    } catch {
      onAnalyzed(emptyExtraction(), true, preview)
    }
    navigate('confirm')
  }
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header title="Save a reel" onBack={() => navigate('home')} />
      <main className="content save-content">
        <div>
          <h1>Turn a save into a plan.</h1>
          <p className="intro">
            We’ll pull out the useful details. You decide when it belongs in your life.
          </p>
        </div>
        <div className="field-group">
          <label>Reel link</label>
          <div className="link-chip">
            <Icon name="link" size={18} />
            <span>instagram.com/reel/C8x...</span>
            <Icon name="check" size={17} />
          </div>
        </div>
        <label className={`upload-area ${screenshot ? 'has-screenshot' : ''}`}>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={addScreenshot} />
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
        <div className="privacy-note">
          <span>
            <Icon name="check" size={15} />
          </span>
          <p>Your Instagram login is never needed. Gonna only reads what you share.</p>
        </div>
        {reading && (
          <span className="progress">
            <i />
          </span>
        )}
        <PrimaryButton onClick={read} disabled={!screenshot || reading}>
          {reading ? 'Reading your reel…' : 'Continue'}
        </PrimaryButton>
      </main>
    </div>
  )
}

function ConfirmScreen({
  onSave,
  navigate,
  now,
  extraction,
  analysisFailed,
  screenshotPreview,
}: {
  onSave: (when: string, values: EditableExtraction) => void
  navigate: (view: View) => void
  now: string
  extraction: ReelExtraction
  analysisFailed: boolean
  screenshotPreview: string
}) {
  const [when, setWhen] = useState('Sun 10 AM')
  const [values, setValues] = useState<EditableExtraction>(
    Object.fromEntries(
      extractionKeys.map((key) => [key, extraction[key].value]),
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
      <StatusBar now={now} />
      <Header title="Check the details" onBack={() => navigate('save')} />
      <main className="content confirm-content">
        {analysisFailed && (
          <div className="analysis-error">
            I couldn&apos;t read this one. Fill in the name and save anyway.
          </div>
        )}
        <div className="reel-preview">
          <Image
            src={screenshotPreview || bakeryImage}
            alt="Uploaded reel screenshot"
            fill
            sizes="350px"
            unoptimized={screenshotPreview.startsWith('data:')}
          />
          <div className="reel-overlay">
            <span>{values.name || 'YOUR SAVED REEL'}</span>
            <b>{values.area || 'Add the missing details below'}</b>
          </div>
          <span className="reel-badge">REEL</span>
        </div>
        <section className="facts">
          {extractionKeys.map((key) => {
            const found = Boolean(extraction[key].value)
            const lowConfidence = found && extraction[key].confidence < 0.65
            return (
              <label
                className={`fact-row ${found ? '' : 'missing'} ${lowConfidence ? 'low-confidence' : ''}`}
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
                  <small>Not found. Add it or skip.</small>
                )}
              </label>
            )
          })}
        </section>
        <section className="when-section">
          <span className="step-label">MAKE IT REAL</span>
          <h2>When do you want to go?</h2>
          <div className="suggestions">
            {[
              ['Sun 10 AM', 'free until 2'],
              ['Sat 4 PM', 'free until 7'],
              ['Next Sun 11 AM', ''],
            ].map(([title, reason]) => (
              <button
                key={title}
                className={`suggestion-chip ${when === title ? 'selected' : ''}`}
                onClick={() => setWhen(title)}
              >
                <b>{title}</b>
                {reason && <small>{reason}</small>}
              </button>
            ))}
          </div>
          <div className="secondary-chips">
            {['This weekend', 'Someday'].map((item) => (
              <button
                key={item}
                onClick={() => setWhen(item)}
                className={when === item ? 'active' : ''}
              >
                {item}
              </button>
            ))}
          </div>
        </section>
        <PrimaryButton onClick={() => onSave(when, values)} icon="check">
          Save the plan
        </PrimaryButton>
      </main>
    </div>
  )
}

function LockScreen({
  now,
  plan,
  navigate,
}: {
  now: string
  plan: Plan
  navigate: (view: View) => void
}) {
  return (
    <div className="screen lock-screen">
      <div className="lock-wallpaper" />
      <StatusBar dark now={now} />
      <main className="lock-content">
        <div className="lock-icon">
          <Icon name="clock" size={22} />
        </div>
        <div className="lock-time">{formatTime(now)}</div>
        <div className="lock-date">{formatDay(now)}</div>
        <button className="notification" onClick={() => navigate('moment')}>
          <div className="notification-head">
            <div className="notification-app">
              <span className="app-mark">g</span>
              <b>GONNA</b>
            </div>
            <span>now</span>
          </div>
          <h2>{plan.title}?</h2>
          <p>
            {plan.type} · {plan.area} · {plan.detail}
          </p>
        </button>
        <div className="lock-hint">Tap the notification to open your plan</div>
      </main>
      <div className="lock-actions">
        <button>
          <Icon name="camera" />
        </button>
        <span />
      </div>
    </div>
  )
}

function MomentScreen({
  plan,
  now,
  onOutcome,
  onPush,
  navigate,
}: {
  plan: Plan
  now: string
  onOutcome: (outcome: PlanOutcome) => void
  onPush: () => void
  navigate: (view: View) => void
}) {
  const isNow =
    Math.abs(parseLocal(plan.when).getTime() - parseLocal(now).getTime()) < 3 * 60 * 60 * 1000
  return (
    <div className="screen moment-screen">
      <StatusBar dark now={now} />
      <main className="moment-content">
        <div className="moment-top">
          <div className="wordmark inverse">
            gonna<span>.</span>
          </div>
          <button className="moment-close" onClick={() => navigate('home')}>
            Close
          </button>
        </div>
        <div className="moment-image">
          <Image src={plan.image} alt={plan.title} fill sizes="350px" unoptimized />
          <span>Saved {formatDay(plan.savedAt)}</span>
        </div>
        <div className="moment-copy">
          <span className="moment-kicker">{isNow ? 'A GOOD TIME TO GO' : 'YOUR SAVED PLAN'}</span>
          <h1>{plan.title}</h1>
          <p>
            {plan.area} · {plan.type}
          </p>
          <div className="moment-meta">
            <span>
              <small>WHEN</small>
              <b>{formatPlanTime(plan.when)}</b>
            </span>
            <span>
              <small>DETAILS</small>
              <b>{plan.detail}</b>
            </span>
          </div>
          <a href={plan.reelUrl} target="_blank" rel="noreferrer">
            Open original reel <Icon name="arrow" size={17} />
          </a>
        </div>
        <div className="moment-actions">
          <button className="going-btn" onClick={() => onOutcome('went')}>
            Going <Icon name="arrow" />
          </button>
          <div>
            <button onClick={onPush}>Next week</button>
            <button onClick={() => onOutcome('released')}>Not anymore</button>
          </div>
        </div>
      </main>
    </div>
  )
}

function CheckInScreen({ goTo }: { goTo: (screen: number) => void }) {
  return (
    <div className="screen">
      <StatusBar now="2026-11-15T20:42" />
      <Header />
      <main className="content centered-content">
        <div className="checkin-image">
          <Image
            src={bakeryImage}
            alt="Butter and Crumble pastries"
            fill
            sizes="350px"
            unoptimized
          />
          <span>
            <Icon name="check" size={16} /> Planned for this morning
          </span>
        </div>
        <div className="checkin-copy">
          <span className="step-label">QUICK CHECK-IN</span>
          <h1>Did you make it to Butter and Crumble?</h1>
          <p>No guilt either way. This helps Gonna know what to bring back.</p>
        </div>
        <div className="choice-stack">
          <PrimaryButton onClick={() => goTo(2)}>Yes</PrimaryButton>
          <button className="outline-btn" onClick={() => goTo(2)}>
            Not this time
          </button>
        </div>
      </main>
    </div>
  )
}

function StillWantScreen({ goTo }: { goTo: (screen: number) => void }) {
  return (
    <div className="screen">
      <StatusBar />
      <Header />
      <main className="content centered-content still-content">
        <div className="still-photo">
          <Image src={bakeryImage} alt="Butter and Crumble reel" fill sizes="350px" unoptimized />
          <span>Moved 3 times</span>
        </div>
        <div className="checkin-copy">
          <span className="step-label">A SMALL RESET</span>
          <h1>You’ve moved this 3 times. Still want it?</h1>
          <p>Butter and Crumble has been waiting in your plans since November 2.</p>
        </div>
        <div className="equal-actions">
          <button className="outline-btn" onClick={() => goTo(2)}>
            Keep
          </button>
          <button className="outline-btn" onClick={() => goTo(2)}>
            Let it go
          </button>
        </div>
        <div className="gentle-note">
          Letting go is fine. <b>4 plans cleared this month.</b>
        </div>
      </main>
    </div>
  )
}

function WeeklyScreen({ goTo }: { goTo: (screen: number) => void }) {
  const [listening, setListening] = useState(true)
  return (
    <div className={`screen voice-screen ${listening ? 'voice-listening' : ''}`}>
      <StatusBar />
      <Header />
      <main className="content weekly-content">
        <div className="eyebrow">
          <span>WEEK 46</span> Sunday reset
        </div>
        <div>
          <h1>Anything different this week?</h1>
          <p className="intro">Tell us only what changed. We’ll leave the rest alone.</p>
        </div>
        <div className="voice-stage compact">
          <MicButton active={listening} onClick={() => setListening(!listening)} />
          <div className="voice-label">{listening ? 'Listening' : 'Tap to add a change'}</div>
        </div>
        <div className="transcript-card">
          <div className="transcript-top">
            <span>This week</span>
            <span className="live-dot">LIVE</span>
          </div>
          <p>“Midterm Thursday, no gym Wednesday.”</p>
        </div>
        {!listening && (
          <div className="question-card">
            <span>SCHEDULE CONFLICT</span>
            <h3>SFMOMA student night clashes with your midterm. Move it to next Thursday?</h3>
            <div>
              <button className="move-btn" onClick={() => goTo(2)}>
                Move
              </button>
              <button onClick={() => goTo(2)}>Keep it</button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

function MyWeekScreen({
  now,
  commitments,
  setCommitments,
  navigate,
}: {
  now: string
  commitments: Commitment[]
  setCommitments: (value: Commitment[]) => void
  navigate: (view: View) => void
}) {
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
  const addCommitment = () =>
    setCommitments([
      ...commitments,
      {
        id: `commitment-${Date.now()}`,
        title: 'Study block',
        days: [parseLocal(now).getDay()],
        start: '16:00',
        end: '17:00',
        kind: 'class',
      },
    ])

  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header title="My week" onBack={() => navigate('home')} />
      <main className="content my-week-content">
        <div>
          <span className="step-label">YOUR USUAL RHYTHM</span>
          <h1>Make space for the things you saved.</h1>
          <p className="intro">Gonna uses these windows to surface plans at useful moments.</p>
        </div>
        <div className="week-summary">
          {commitments.map((item) => (
            <article className="commitment-row" key={item.id}>
              <span className={`commitment-mark ${item.kind}`} />
              <div>
                <b>{item.title}</b>
                <small>
                  {item.days.map((day) => dayNames[day]).join(', ')} ·{' '}
                  {formatTime(`2026-11-15T${item.start}`)}–{formatTime(`2026-11-15T${item.end}`)}
                </small>
              </div>
              <button
                onClick={() => setCommitments(commitments.filter(({ id }) => id !== item.id))}
                aria-label={`Remove ${item.title}`}
              >
                Remove
              </button>
            </article>
          ))}
        </div>
        <button className="outline-btn" onClick={addCommitment}>
          Add a study block today
        </button>
      </main>
    </div>
  )
}

function DemoClock({
  now,
  setNow,
  onReset,
}: {
  now: string
  setNow: (value: string) => void
  onReset: () => void
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(now)
  useEffect(() => setDraft(now), [now])

  return (
    <>
      <div className="demo-controls">
        <button className="demo-clock" onClick={() => setOpen(true)}>
          <Icon name="clock" size={14} /> {formatPlanTime(now)}
        </button>
      </div>
      {open && (
        <div className="clock-backdrop" role="presentation" onClick={() => setOpen(false)}>
          <section
            className="clock-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="clock-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="clock-sheet-head">
              <div>
                <span className="step-label">DEMO CLOCK</span>
                <h2 id="clock-title">Choose “now”</h2>
              </div>
              <button onClick={() => setOpen(false)} aria-label="Close demo clock">
                Close
              </button>
            </div>
            <p>Every date, greeting, notification, and plan uses this time.</p>
            <label>
              Day and time
              <input
                type="datetime-local"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <PrimaryButton
              onClick={() => {
                if (draft) setNow(draft)
                setOpen(false)
              }}
            >
              Set demo time
            </PrimaryButton>
            <button
              className="reset-demo"
              onClick={() => {
                onReset()
                setOpen(false)
              }}
            >
              Reset demo
            </button>
          </section>
        </div>
      )}
    </>
  )
}

function App() {
  const [view, setView] = useState<View>('home')
  const [commitments, setCommitments] = useStoredState('gonna.commitments', seedCommitments)
  const [plans, setPlans] = useStoredState('gonna.plans', seedPlans)
  const [stats, setStats] = useStoredState('gonna.stats', seedStats)
  const [now, setNow] = useStoredState('gonna.now', seedNow)
  const [selectedPlanId, setSelectedPlanId] = useState(seedPlans[0].id)
  const [extraction, setExtraction] = useState<ReelExtraction>(emptyExtraction)
  const [analysisFailed, setAnalysisFailed] = useState(false)
  const [screenshotPreview, setScreenshotPreview] = useState('')
  const selectedPlan = plans.find(({ id }) => id === selectedPlanId) ?? plans[0] ?? seedPlans[0]

  const openPlan = (id: string) => {
    setSelectedPlanId(id)
    setView('moment')
  }

  const saveReelPlan = (choice: string, values: EditableExtraction) => {
    const dates: Record<string, string> = {
      'Sun 10 AM': '2026-11-15T10:00',
      'Sat 4 PM': '2026-11-21T16:00',
      'Next Sun 11 AM': '2026-11-22T11:00',
      'This weekend': '2026-11-21T10:00',
      Someday: '2026-12-01T10:00',
    }
    const plan: Plan = {
      id: `reel-${Date.now()}`,
      title: values.name.trim() || 'Saved reel',
      type: values.type.trim() || 'Place',
      area: values.area.trim() || 'Area not added',
      detail:
        [values.hours.trim(), values.cost.trim(), values.dates.trim()]
          .filter(Boolean)
          .join(' · ') || 'Details not added',
      when: dates[choice] ?? '2026-11-15T10:00',
      pushCount: 0,
      outcome: 'planned',
      image: bakeryImage,
      reelUrl: 'https://www.instagram.com/',
      savedAt: now,
    }
    setPlans([...plans, plan])
    setSelectedPlanId(plan.id)
    setView('lock')
  }

  const resolvePlan = (outcome: PlanOutcome) => {
    setPlans(plans.map((plan) => (plan.id === selectedPlan.id ? { ...plan, outcome } : plan)))
    if (outcome === 'went') {
      setStats({ ...stats, resolved: stats.resolved + 1, went: stats.went + 1 })
    } else if (outcome === 'released') {
      setStats({ ...stats, resolved: stats.resolved + 1, released: stats.released + 1 })
    }
    setView('home')
  }

  const pushPlan = () => {
    const later = parseLocal(selectedPlan.when)
    later.setDate(later.getDate() + 7)
    const nextWhen = `${later.getFullYear()}-${String(later.getMonth() + 1).padStart(2, '0')}-${String(
      later.getDate(),
    ).padStart(2, '0')}T${String(later.getHours()).padStart(2, '0')}:${String(
      later.getMinutes(),
    ).padStart(2, '0')}`
    setPlans(
      plans.map((plan) =>
        plan.id === selectedPlan.id
          ? { ...plan, when: nextWhen, pushCount: plan.pushCount + 1 }
          : plan,
      ),
    )
    setView('home')
  }

  const resetDemo = () => {
    setCommitments(seedCommitments)
    setPlans(seedPlans)
    setStats(seedStats)
    setNow(seedNow)
    setSelectedPlanId(seedPlans[0].id)
    setView('home')
  }

  const renderView = () => {
    switch (view) {
      case 'week':
        return (
          <MyWeekScreen
            now={now}
            commitments={commitments}
            setCommitments={setCommitments}
            navigate={setView}
          />
        )
      case 'save':
        return (
          <SaveScreen
            navigate={setView}
            now={now}
            onAnalyzed={(result, failed, preview) => {
              setExtraction(result)
              setAnalysisFailed(failed)
              setScreenshotPreview(preview)
            }}
          />
        )
      case 'confirm':
        return (
          <ConfirmScreen
            navigate={setView}
            now={now}
            onSave={saveReelPlan}
            extraction={extraction}
            analysisFailed={analysisFailed}
            screenshotPreview={screenshotPreview}
          />
        )
      case 'lock':
        return <LockScreen navigate={setView} now={now} plan={selectedPlan} />
      case 'moment':
        return (
          <MomentScreen
            plan={selectedPlan}
            now={now}
            navigate={setView}
            onOutcome={resolvePlan}
            onPush={pushPlan}
          />
        )
      default:
        return (
          <HomeScreen
            now={now}
            plans={plans}
            stats={stats}
            openPlan={openPlan}
            navigate={setView}
          />
        )
    }
  }

  return (
    <div className="demo-stage">
      <div className="phone-frame">
        {renderView()}
        <DemoClock now={now} setNow={setNow} onReset={resetDemo} />
      </div>
      <div className="desktop-note">
        <b>Gonna</b>
        <span>Save the plan, not just the reel.</span>
      </div>
    </div>
  )
}

export default App
