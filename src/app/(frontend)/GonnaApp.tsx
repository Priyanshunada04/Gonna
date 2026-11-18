'use client'

import Image from 'next/image'
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  addMinutes,
  appliesOn,
  datePart,
  findNewClashes,
  findTimeClash,
  formatPlanDate,
  formatPlanDateTime,
  formatShortTime,
  minutesOf,
  nextWeekTime,
  parseOpenHours,
  planMinutes,
  suggestThisWeekend,
  suggestTimes,
  weekdayOf,
  type Suggestion,
  type TimeClash,
} from '@/lib/free-time'
import { myWeekCommitments } from '@/lib/my-week'
import { asksStillWant, findCheckInPlan, monthStats } from '@/lib/outcomes'
import {
  applyWeekReply,
  checkWeekReply,
  maxWeekTextLength,
  needsAnswer,
  type CurrentWeekItem,
  type WeekReply,
} from '@/lib/parse-week'
import { describeReelLink, parseReelLink } from '@/lib/reel-link'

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
  kind: 'class' | 'work' | 'gym' | 'study' | 'other'
  // A one-off on this date ("YYYY-MM-DD"); `days` is then just its weekday.
  date?: string
  // Dates a repeating commitment doesn't happen ("no gym this Wednesday").
  skip?: string[]
}

type PlanOutcome = 'planned' | 'went' | 'not-this-time' | 'released'

type Plan = {
  id: string
  title: string
  type: string
  area: string
  detail: string
  // "YYYY-MM-DDTHH:MM", or null for Someday: no date, no check-in, no notification.
  when: string | null
  pushCount: number
  outcome: PlanOutcome
  image: string
  reelUrl: string
  savedAt: string
  // Time of day ("HH:MM") you're free until, from the free window the plan was saved into.
  freeUntil?: string
  // Opening hours as read from the screenshot ("8 AM–5 PM"), for fitting times.
  hours?: string
  // Demo-clock time the outcome was recorded; Home's "This month" counts these.
  resolvedAt?: string
  // pushCount when "Keep" was tapped on "Still want this?"; it asks again after a push.
  keptAtPush?: number
}

export type View =
  | 'home'
  | 'week'
  | 'save'
  | 'quick-save'
  | 'details'
  | 'add-screenshot'
  | 'confirm'
  | 'reschedule'
  | 'lock'
  | 'moment'
  | 'checkin'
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
const parseWeekURL = '/api/parse-week'
const uploadMaxEdge = 1600
const uploadJpegQuality = 0.85
const thumbnailWidth = 400
const thumbnailMaxBytes = 60 * 1024
const thumbnailQualities = [0.72, 0.6, 0.48]

// Paints `source` onto a white canvas at `scale` (JPEG has no alpha, so transparent
// PNG/WebP areas come out white instead of black). Null if there's no 2D context.
function drawScaled(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  scale: number,
) {
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)
  return canvas
}

async function decodeImage(objectURL: string) {
  const image = new window.Image()
  image.decoding = 'async'
  image.src = objectURL
  await image.decode()
  return image
}

// Downscale to at most 1600px on the long edge and re-encode as JPEG so uploads
// stay well under Vercel's 4.5 MB request body limit. Falls back to the original
// file if the browser can't decode or encode it; the server still enforces 8 MB.
async function prepareScreenshotUpload(file: File): Promise<File> {
  const objectURL = URL.createObjectURL(file)
  try {
    const image = await decodeImage(objectURL)
    const scale = Math.min(1, uploadMaxEdge / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = drawScaled(image, image.naturalWidth, image.naturalHeight, scale)
    if (!canvas) return file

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

// Bytes of JPEG inside a base64 data: URL.
const dataURLBytes = (dataURL: string) => {
  const base64 = dataURL.slice(dataURL.indexOf(',') + 1)
  return Math.floor((base64.length * 3) / 4) - (base64.match(/=+$/)?.[0].length ?? 0)
}

// A ~400px-wide JPEG data: URL of the screenshot, small enough (≤ 60 KB) to keep with
// the plan in localStorage. Steps the quality down, then the size. '' if it can't be made.
async function makeScreenshotThumbnail(file: File): Promise<string> {
  const objectURL = URL.createObjectURL(file)
  try {
    const image = await decodeImage(objectURL)
    let canvas = drawScaled(
      image,
      image.naturalWidth,
      image.naturalHeight,
      Math.min(1, thumbnailWidth / image.naturalWidth),
    )
    for (let attempt = 0; canvas && attempt < 4; attempt++) {
      for (const quality of thumbnailQualities) {
        const dataURL = canvas.toDataURL('image/jpeg', quality)
        if (dataURL.startsWith('data:image/jpeg') && dataURLBytes(dataURL) <= thumbnailMaxBytes) {
          return dataURL
        }
      }
      canvas = drawScaled(canvas, canvas.width, canvas.height, 0.75)
    }
    return ''
  } catch {
    return ''
  } finally {
    URL.revokeObjectURL(objectURL)
  }
}

// The seed week is a real one (src/lib/my-week.ts), shared with the free-time tests.
const seedCommitments: Commitment[] = myWeekCommitments.map(({ type, ...item }, index) => ({
  ...item,
  id: `week-${index}`,
  kind: type === 'shift' ? 'work' : type,
}))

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
    when: '2026-11-21T14:30',
    pushCount: 1,
    outcome: 'planned',
    image: trailImage,
    reelUrl: 'https://www.instagram.com/',
    savedAt: '2026-11-11T20:10',
  },
]

const seedNow = '2026-11-15T07:00'

function useStoredState<T>(key: string, initialValue: T, migrate?: (saved: T) => T) {
  const [value, setValue] = useState<T>(initialValue)
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key)
      if (saved) {
        const parsed = JSON.parse(saved) as T
        setValue(migrate ? migrate(parsed) : parsed)
      }
    } catch {
      localStorage.removeItem(key)
    } finally {
      setLoaded(true)
    }
    // `migrate` only matters on the first load, so it's left out of the deps.
  }, [key])
  useEffect(() => {
    if (!loaded) return
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // Storage full or blocked: keep working in memory rather than crashing the app.
    }
  }, [key, loaded, value])
  return [value, setValue] as const
}

// A plan's picture is its own screenshot thumbnail (a data: URL) or a seed plan's photo.
// Plans saved before thumbnails existed carry a stock photo instead; show the link icon.
const seedImages = new Set([museumImage, trailImage])
const migratePlans = (plans: Plan[]) =>
  plans.map((plan) =>
    !plan.image || plan.image.startsWith('data:image/') || seedImages.has(plan.image)
      ? plan
      : { ...plan, image: '' },
  )

const parseLocal = (value: string) => new Date(`${value}:00`)
const formatTime = (value: string | Date) =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(
    typeof value === 'string' ? parseLocal(value) : value,
  )
const formatDay = (value: string | Date) =>
  new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).format(
    typeof value === 'string' ? parseLocal(value) : value,
  )
// "Sat, Nov 21, 4 PM" / "Tue, Nov 17, 11:30 AM"
const formatPlanTime = formatPlanDateTime

// What the "When?" screen saves: a time from the free-time engine, or none (Someday).
type WhenChoice = { when: string | null; freeUntil?: string }

const savedPlaceholderTitle = 'Saved reel'
const planMeta = (plan: Plan) =>
  [plan.type, plan.area].filter(Boolean).join(' · ') ||
  `Reel from ${describeReelLink(plan.reelUrl).host}`
const reelHref = (plan: Plan) => parseReelLink(plan.reelUrl) ?? undefined
const otherPlans = (plans: Plan[], id: string) => plans.filter((plan) => plan.id !== id)

// "2 PM" you're free until on the plan's day: the end of the free window it was saved
// into, otherwise the next commitment that day. Null when unknown or there's no time.
function planFreeUntil(plan: Plan, commitments: Commitment[]) {
  if (!plan.when) return null
  const time = plan.when.slice(11, 16)
  const date = datePart(plan.when)
  const next =
    plan.freeUntil ??
    commitments
      .filter((item) => appliesOn(item, date) && item.start > time)
      .map((item) => item.start)
      .sort()[0]
  return next && next > time ? formatShortTime(next) : null
}

// "today", "yesterday", "Sunday" or "on Nov 2", relative to the demo clock.
function savedDayLabel(savedAt: string, now: string) {
  const startOfDay = (value: string) => parseLocal(`${value.slice(0, 10)}T00:00`).getTime()
  const days = Math.round((startOfDay(now) - startOfDay(savedAt)) / (24 * 60 * 60 * 1000))
  if (days === 0) return 'today'
  if (days === 1) return 'yesterday'
  const date = parseLocal(savedAt)
  if (days > 1 && days < 7)
    return new Intl.DateTimeFormat('en-US', { weekday: 'long' }).format(date)
  return `on ${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date)}`
}

// Gonna checks in (the lock-screen notification) this many minutes before a plan.
const checkInLeadMinutes = 30

// "3:30 PM": when Gonna will check in for a plan, or null if that moment has passed.
function checkInTime(when: string, now: string) {
  const checkIn = addMinutes(when, -checkInLeadMinutes)
  return checkIn >= now ? formatShortTime(checkIn.slice(11, 16)) : null
}

// "Saved for Sat, Nov 21, 4 PM. I'll check in at 3:30 PM." (check-in left out once it's
// passed). A Someday plan has no time and no check-in.
function PlanConfirmation({ lead, when, now }: { lead: string; when: string | null; now: string }) {
  const checkIn = when && checkInTime(when, now)
  return (
    <div className="saved-note" role="status">
      <span>
        <Icon name="check" size={15} />
      </span>
      {when ? (
        <p>
          {lead} <b>{formatPlanTime(when)}</b>.{checkIn && ` I’ll check in at ${checkIn}.`}
        </p>
      ) : (
        <p>
          {lead} <b>someday</b>. No date, so no check-ins.
        </p>
      )}
    </div>
  )
}

// The planned plan whose check-in window (the 30 minutes before it) contains `now`.
function findDuePlan(plans: Plan[], now: string) {
  const windowEnd = addMinutes(now, checkInLeadMinutes)
  return plans
    .filter(
      (plan): plan is Plan & { when: string } =>
        plan.outcome === 'planned' && !!plan.when && plan.when >= now && plan.when <= windowEnd,
    )
    .sort((a, b) => a.when.localeCompare(b.when))[0]
}

const partOfDay = (when: string) => {
  const minutes = minutesOf(when.slice(11, 16))
  return minutes < 12 * 60 ? 'morning' : minutes < 17 * 60 ? 'afternoon' : 'evening'
}

type IconName =
  | 'arrow'
  | 'back'
  | 'calendar'
  | 'camera'
  | 'check'
  | 'chevron'
  | 'clock'
  | 'edit'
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
    edit: (
      <>
        <path d="M4 20h4L19 9l-4-4L4 16Z" />
        <path d="m13.5 6.5 4 4" />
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
      type="button"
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
  time?: string // left out for Someday plans
  onClick: () => void
}) {
  return (
    <button className="plan-row" onClick={onClick}>
      {image ? (
        <Image src={image} alt="" width={50} height={50} unoptimized />
      ) : (
        <span className="plan-placeholder">
          <Icon name="link" />
        </span>
      )}
      <span className="plan-copy">
        <b>{title}</b>
        <small>{meta}</small>
        {time && <em>{time}</em>}
      </span>
      <Icon name="chevron" size={18} />
    </button>
  )
}

function HomeScreen({
  now,
  plans,
  openPlan,
  navigate,
  movedPlan,
}: {
  now: string
  plans: Plan[]
  openPlan: (id: string) => void
  navigate: (view: View) => void
  // Set right after "Next week", so the new date isn't a silent change.
  movedPlan?: Plan
}) {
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
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onAvatar={() => navigate('week')} />
      <main className="content home-content">
        <div className="home-title">
          <p>{formatDay(now)}</p>
          <h1>{greeting}, Priyanshu.</h1>
        </div>
        {movedPlan && (
          <PlanConfirmation lead={`Moved ${movedPlan.title} to`} when={movedPlan.when} now={now} />
        )}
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
              meta={planMeta(plan)}
              time={formatPlanTime(plan.when)}
              onClick={() => openPlan(plan.id)}
            />
          ))}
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
            {somedayPlans.map((plan) => (
              <PlanRow
                key={plan.id}
                image={plan.image}
                title={plan.title}
                meta={planMeta(plan)}
                onClick={() => openPlan(plan.id)}
              />
            ))}
          </section>
        )}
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

// The one way into saving: a reel link, from /save?u= or pasted here. Continue goes to
// the same "When do you want to go?" screen either way.
function SaveScreen({
  now,
  initialLink,
  onContinue,
  onBack,
}: {
  now: string
  initialLink: string
  onContinue: (reelUrl: string) => void
  onBack: () => void
}) {
  const [link, setLink] = useState(initialLink)
  const [pasteFailed, setPasteFailed] = useState(false)
  const reelUrl = parseReelLink(link)
  const showInvalid = link.trim() !== '' && !reelUrl
  const note = pasteFailed
    ? 'Couldn’t read the clipboard. Paste the link into the field instead.'
    : showInvalid
      ? 'That doesn’t look like a reel link yet.'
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
      <StatusBar now={now} />
      <Header title="Save a reel" onBack={onBack} />
      <main className="content save-content">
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
        <PrimaryButton onClick={() => reelUrl && onContinue(reelUrl)} disabled={!reelUrl}>
          Continue
        </PrimaryButton>
      </main>
    </div>
  )
}

// Optional, after the plan is saved: a screenshot Gonna reads to fill in the details.
function ScreenshotScreen({
  navigate,
  now,
  plan,
  onAnalyzed,
}: {
  navigate: (view: View) => void
  now: string
  plan: Plan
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
      <StatusBar now={now} />
      <Header title="Add details" onBack={() => navigate('details')} />
      <main className="content save-content">
        <div>
          <h1>Let Gonna fill in the details.</h1>
          <p className="intro">
            Add a screenshot of the reel. You’ll check everything before it’s added.
          </p>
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

type WhenKey = number | 'weekend' | 'someday'

// The three best free times (from the free-time engine), plus "This weekend" and "Someday".
// The line underneath spells out what the selected choice means.
function WhenPicker({
  suggestions,
  weekend,
  selected,
  onSelect,
}: {
  suggestions: Suggestion[]
  weekend: Suggestion | null
  selected: WhenKey
  onSelect: (key: WhenKey) => void
}) {
  const chosen =
    selected === 'weekend' ? weekend : typeof selected === 'number' ? suggestions[selected] : null
  return (
    <>
      {suggestions.length > 0 ? (
        <div className="suggestions">
          {suggestions.map((suggestion, index) => (
            <button
              key={suggestion.when}
              className={`suggestion-chip ${selected === index ? 'selected' : ''}`}
              aria-pressed={selected === index}
              onClick={() => onSelect(index)}
            >
              <b>{suggestion.label}</b>
              <small>{suggestion.reason}</small>
            </button>
          ))}
        </div>
      ) : (
        <p className="empty-note">No 90-minute gaps in the next 2 weeks.</p>
      )}
      <div className="secondary-chips">
        {weekend && (
          <button
            className={selected === 'weekend' ? 'active' : ''}
            aria-pressed={selected === 'weekend'}
            onClick={() => onSelect('weekend')}
          >
            This weekend
          </button>
        )}
        <button
          className={selected === 'someday' ? 'active' : ''}
          aria-pressed={selected === 'someday'}
          onClick={() => onSelect('someday')}
        >
          Someday
        </button>
      </div>
      <p className="when-hint" aria-live="polite">
        {chosen
          ? `${formatPlanTime(chosen.when)} · ${chosen.reason}`
          : 'No date, so no check-ins. It waits under Someday on Home.'}
      </p>
    </>
  )
}

function ReelLinkCard({ href }: { href: string }) {
  const { host, label } = describeReelLink(href)
  return (
    <a className="reel-link-card" href={href} target="_blank" rel="noopener noreferrer">
      <span className="reel-link-icon">
        <Icon name="link" size={18} />
      </span>
      <span className="reel-link-copy">
        <b>Reel from {host}</b>
        <small>{label}</small>
      </span>
      <Icon name="arrow" size={16} />
    </a>
  )
}

function QuickSaveScreen({
  now,
  reelUrl,
  suggestions,
  weekend,
  onSave,
  onBack,
}: {
  now: string
  reelUrl: string
  suggestions: Suggestion[]
  weekend: Suggestion | null
  onSave: (choice: WhenChoice) => void
  onBack: () => void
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
      <Header title="Save a reel" onBack={onBack} />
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

function DetailsScreen({
  now,
  plan,
  onScreenshot,
  onName,
  onSkip,
}: {
  now: string
  plan: Plan
  onScreenshot: () => void
  onName: (name: string) => void
  onSkip: () => void
}) {
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header />
      <main className="content details-content">
        <PlanConfirmation lead="Saved for" when={plan.when} now={now} />
        <div>
          <span className="step-label">OPTIONAL</span>
          <h1>Want Gonna to fill in the details?</h1>
          <p className="intro">The plan works without them. Details make the reminder richer.</p>
        </div>
        <div className="detail-options">
          <button className="detail-option" onClick={onScreenshot}>
            <span className="detail-option-icon">
              <Icon name="camera" />
            </span>
            <span className="detail-option-copy">
              <b>Add a screenshot</b>
              <small>Gonna reads the name, area, hours and cost.</small>
            </span>
            <Icon name="chevron" size={18} />
          </button>
          {naming ? (
            <form
              className="name-form"
              onSubmit={(event) => {
                event.preventDefault()
                if (name.trim()) onName(name.trim())
              }}
            >
              <label>
                Name it in a few words
                {/* A plan label, not a person's name: keep iOS from offering contacts. */}
                <input
                  autoFocus
                  type="text"
                  id="plan-label"
                  name="plan-label"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="sentences"
                  enterKeyHint="done"
                  maxLength={60}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="e.g. Taco spot in the Mission"
                />
              </label>
              <PrimaryButton disabled={!name.trim()}>Save name</PrimaryButton>
            </form>
          ) : (
            <button className="detail-option" onClick={() => setNaming(true)}>
              <span className="detail-option-icon">
                <Icon name="edit" />
              </span>
              <span className="detail-option-copy">
                <b>Name it in a few words</b>
                <small>So you know what it is when it comes back.</small>
              </span>
              <Icon name="chevron" size={18} />
            </button>
          )}
        </div>
        <button className="skip-btn" onClick={onSkip}>
          Skip for now
        </button>
      </main>
    </div>
  )
}

// "[Name] closes at 12 PM." (or opens at / is best in the morning / needs about 4 hours)
function clashHeadline(name: string, clash: TimeClash, type?: string) {
  switch (clash.kind) {
    case 'closes':
      return `${name} closes at ${formatShortTime(clash.at)}.`
    case 'opens':
      return `${name} opens at ${formatShortTime(clash.at)}.`
    case 'type':
      return `${name} is best ${clash.phrase}.`
    case 'busy':
      return `${name} needs about ${planMinutes(type) / 60} hours, and that runs into your week.`
  }
}

// Shown after details are added, only when the chosen time clashes with them.
function RescheduleScreen({
  now,
  plan,
  clash,
  suggestion,
  onMove,
  onKeep,
}: {
  now: string
  plan: Plan
  clash: TimeClash
  suggestion: Suggestion
  onMove: () => void
  onKeep: () => void
}) {
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header />
      <main className="content details-content reschedule-content">
        <div>
          <span className="step-label">ONE THING</span>
          <h1>{clashHeadline(plan.title, clash, plan.type)}</h1>
          <h2 className="reschedule-question">Move to {suggestion.label}?</h2>
          <p className="intro">
            {formatPlanTime(suggestion.when)} · {suggestion.reason}. You picked{' '}
            {plan.when ? formatPlanTime(plan.when) : 'no time'}.
          </p>
        </div>
        <div className="choice-stack">
          <PrimaryButton onClick={onMove} icon="check">
            Move
          </PrimaryButton>
          <button className="outline-btn" onClick={onKeep}>
            Keep my time
          </button>
        </div>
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
  onSave: (values: EditableExtraction) => void
  navigate: (view: View) => void
  now: string
  extraction: ReelExtraction
  analysisFailed: boolean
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
      <StatusBar now={now} />
      <Header title="Check the details" onBack={() => navigate('add-screenshot')} />
      <main className="content confirm-content">
        {analysisFailed && (
          <div className="analysis-error">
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
        <PrimaryButton onClick={() => onSave(values)} icon="check">
          Save details
        </PrimaryButton>
      </main>
    </div>
  )
}

function LockScreen({
  now,
  plan,
  commitments,
  navigate,
}: {
  now: string
  plan: Plan
  commitments: Commitment[]
  navigate: (view: View) => void
}) {
  const freeUntil = planFreeUntil(plan, commitments)
  // Only the parts that are known: "You saved this today · Mission · you're free until 7:00 PM"
  const body = [
    `You saved this ${savedDayLabel(plan.savedAt, now)}`,
    plan.area,
    freeUntil && `you’re free until ${freeUntil}`,
  ]
    .filter(Boolean)
    .join(' · ')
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
          <h2>
            {plan.title}
            {plan.when && ` this ${partOfDay(plan.when)}`}?
          </h2>
          <p>{body}</p>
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
  commitments,
  onOutcome,
  onPush,
  navigate,
}: {
  plan: Plan
  now: string
  commitments: Commitment[]
  onOutcome: (outcome: PlanOutcome) => void
  onPush: () => void
  navigate: (view: View) => void
}) {
  const isNow =
    !!plan.when &&
    Math.abs(parseLocal(plan.when).getTime() - parseLocal(now).getTime()) < 3 * 60 * 60 * 1000
  const freeUntil = plan.detail ? null : planFreeUntil(plan, commitments)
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
        {plan.image ? (
          <div className="moment-image">
            <Image src={plan.image} alt={plan.title} fill sizes="350px" unoptimized />
            <span>Saved {formatDay(plan.savedAt)}</span>
          </div>
        ) : (
          <a
            className="moment-image no-image"
            href={reelHref(plan)}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Icon name="link" size={30} />
            <b>Watch the reel again</b>
            <span>Saved {formatDay(plan.savedAt)}</span>
          </a>
        )}
        <div className="moment-copy">
          <span className="moment-kicker">{isNow ? 'A GOOD TIME TO GO' : 'YOUR SAVED PLAN'}</span>
          <h1>{plan.title}</h1>
          <p>{[plan.area, plan.type].filter(Boolean).join(' · ') || planMeta(plan)}</p>
          <div className="moment-meta">
            <span>
              <small>WHEN</small>
              <b>{plan.when ? formatPlanTime(plan.when) : 'Someday'}</b>
            </span>
            {plan.detail ? (
              <span>
                <small>DETAILS</small>
                <b>{plan.detail}</b>
              </span>
            ) : (
              freeUntil && (
                <span>
                  <small>FREE UNTIL</small>
                  <b>{freeUntil}</b>
                </span>
              )
            )}
          </div>
          <a href={reelHref(plan)} target="_blank" rel="noopener noreferrer">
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

// The plan's own screenshot thumbnail, or the link icon (linking to the reel) when there's
// none. Never a stock photo.
function PlanPicture({
  plan,
  className,
  label,
}: {
  plan: Plan
  className: string
  label: ReactNode
}) {
  return plan.image ? (
    <div className={className}>
      <Image src={plan.image} alt={plan.title} fill sizes="350px" unoptimized />
      <span>{label}</span>
    </div>
  ) : (
    <a
      className={`${className} no-image`}
      href={reelHref(plan)}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Watch the reel again"
    >
      <Icon name="link" size={30} />
      <span>{label}</span>
    </a>
  )
}

// "the plan from that reel" until it has a real name.
const planName = (plan: Plan) =>
  plan.title === savedPlaceholderTitle ? 'the plan from that reel' : plan.title

// "Did you make it?": at 8 PM on a plan's day when no outcome was recorded (findCheckInPlan).
function CheckInScreen({
  now,
  plan,
  onAnswer,
  onAvatar,
}: {
  now: string
  plan: Plan & { when: string }
  onAnswer: (outcome: 'went' | 'not-this-time') => void
  onAvatar: () => void
}) {
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onAvatar={onAvatar} />
      <main className="content centered-content">
        <PlanPicture
          plan={plan}
          className="checkin-image"
          label={
            <>
              <Icon name="check" size={16} /> Planned for this {partOfDay(plan.when)}
            </>
          }
        />
        <div className="checkin-copy">
          <span className="step-label">QUICK CHECK-IN</span>
          <h1>Did you make it to {planName(plan)}?</h1>
          <p>No guilt either way. This helps Gonna know what to bring back.</p>
        </div>
        <div className="choice-stack">
          <PrimaryButton onClick={() => onAnswer('went')}>Yes</PrimaryButton>
          <button className="outline-btn" onClick={() => onAnswer('not-this-time')}>
            Not this time
          </button>
        </div>
      </main>
    </div>
  )
}

// "Still want this?": on the moment card once a plan has been pushed 3 times (asksStillWant).
// Keep and Let it go carry equal weight.
function StillWantScreen({
  now,
  plan,
  cleared,
  onKeep,
  onLetGo,
  onAvatar,
}: {
  now: string
  plan: Plan
  cleared: number // plans let go this month
  onKeep: () => void
  onLetGo: () => void
  onAvatar: () => void
}) {
  const since = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(
    parseLocal(plan.savedAt),
  )
  const name = plan.title === savedPlaceholderTitle ? 'This reel' : plan.title
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onAvatar={onAvatar} />
      <main className="content centered-content still-content">
        <PlanPicture plan={plan} className="still-photo" label={`Moved ${plan.pushCount} times`} />
        <div className="checkin-copy">
          <span className="step-label">A SMALL RESET</span>
          <h1>You’ve moved this {plan.pushCount} times. Still want it?</h1>
          <p>
            {name} has been waiting in your plans since {since}.
          </p>
        </div>
        <div className="equal-actions">
          <button className="outline-btn" onClick={onKeep}>
            Keep
          </button>
          <button className="outline-btn" onClick={onLetGo}>
            Let it go
          </button>
        </div>
        <div className="gentle-note">
          Letting go is fine.
          {cleared > 0 && (
            <>
              {' '}
              <b>
                {cleared} {cleared === 1 ? 'plan' : 'plans'} cleared this month.
              </b>
            </>
          )}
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

// ---------- My week

// parse-week speaks in commitment types; the app's marks call a shift `work`.
const toWeekItem = ({
  id,
  title,
  days,
  start,
  end,
  kind,
  date,
  skip,
}: Commitment): CurrentWeekItem => ({
  id,
  title,
  type: kind === 'work' ? 'shift' : kind,
  days,
  start,
  end,
  date: date ?? '',
  skip: skip ?? [],
})
const kindOf = (type: CurrentWeekItem['type']): Commitment['kind'] =>
  type === 'shift' ? 'work' : type
const fromWeekItem = ({ id, title, type, days, start, end, date, skip }: CurrentWeekItem) => {
  const item: Commitment = { id, title, days, start, end, kind: kindOf(type) }
  if (date) item.date = date
  if (skip.length) item.skip = skip
  return item
}

const weekdayShort = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
// One-offs that have passed are kept but not shown.
const isUpcoming = (item: { date?: string }, today: string) => !item.date || item.date >= today

// "Mon, Wed · 9:00 AM–1:00 PM", "Thu, Nov 19 · 2:00 PM–4:00 PM", "… · not Wed, Nov 18"
function describeCommitment(
  item: { days: number[]; start: string; end: string; date?: string; skip?: string[] },
  today: string,
) {
  const when = item.date
    ? formatPlanDate(item.date)
    : item.days.map((day) => weekdayShort[day]).join(', ')
  const time = item.start
    ? `${formatTime(`2026-11-15T${item.start}`)}–${formatTime(`2026-11-15T${item.end}`)}`
    : 'time to pick'
  const skipped = (item.skip ?? []).filter((date) => date >= today)
  return `${when} · ${time}${skipped.length ? ` · not ${skipped.map(formatPlanDate).join(', ')}` : ''}`
}

// The week drawn from real data: Monday first, 6 AM to 10 PM.
const gridStart = 6 * 60
const gridEnd = 22 * 60
const gridY = (minutes: number) =>
  22 + ((Math.min(Math.max(minutes, gridStart), gridEnd) - gridStart) / (gridEnd - gridStart)) * 172
const gridDays = [1, 2, 3, 4, 5, 6, 0]

function WeekGrid({
  items,
  changed,
  today,
}: {
  items: CurrentWeekItem[]
  changed: Set<string>
  today: string
}) {
  return (
    <div className="week-grid drawn" role="img" aria-label="Your week at a glance">
      <div className="grid-times">
        {[6, 10, 14, 18, 22].map((hour) => (
          <span key={hour} style={{ top: gridY(hour * 60) - 7 }}>
            {formatShortTime(hour * 60).replace(/ ([AP])M/, (_, half: string) =>
              half.toLowerCase(),
            )}
          </span>
        ))}
      </div>
      <div className="day-columns">
        {gridDays.map((day) => (
          <div className="day-column" key={day}>
            <b>{weekdayShort[day][0]}</b>
            {items
              .filter(
                (item) =>
                  item.start &&
                  isUpcoming(item, today) &&
                  (item.date ? weekdayOf(item.date) === day : item.days.includes(day)),
              )
              .map((item) => {
                const top = gridY(minutesOf(item.start))
                const height = Math.max(6, gridY(minutesOf(item.end)) - top)
                return (
                  <span
                    key={item.id}
                    className={`event ${kindOf(item.type)} ${changed.has(item.id) ? 'is-changed' : ''}`}
                    style={{ top, height }}
                    title={`${item.title} · ${describeCommitment(item, today)}`}
                  >
                    {height >= 16 ? item.title.split(' ')[0] : ''}
                  </span>
                )
              })}
          </div>
        ))}
      </div>
    </div>
  )
}

// The browser's speech recognition, where there is one (Chrome, Safari). Only what's used.
type SpeechRecognitionLike = {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult:
    | ((event: {
        resultIndex: number
        results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>
      }) => void)
    | null
  onend: (() => void) | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
}
const speechRecognition = () => {
  const speechWindow = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
  }
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null
}

// A mic with a live transcript. `supported` is only known after the page loads, so the
// button stays hidden on the server render and where there's no speech recognition.
function useSpeechInput(onWords: (words: string) => void) {
  const [supported, setSupported] = useState(false)
  const [listening, setListening] = useState(false)
  const [interim, setInterim] = useState('')
  const recognition = useRef<SpeechRecognitionLike | null>(null)
  const onWordsRef = useRef(onWords)
  onWordsRef.current = onWords
  useEffect(() => {
    setSupported(!!speechRecognition())
    return () => recognition.current?.stop()
  }, [])

  const start = () => {
    const Recognition = speechRecognition()
    if (!Recognition || recognition.current) return
    const session = new Recognition()
    session.continuous = true
    session.interimResults = true
    session.lang = 'en-US'
    session.onresult = (event) => {
      let pending = ''
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index]
        if (result.isFinal) onWordsRef.current(result[0].transcript.trim())
        else pending += result[0].transcript
      }
      setInterim(pending.trim())
    }
    session.onend = session.onerror = () => {
      recognition.current = null
      setListening(false)
      setInterim('')
    }
    try {
      session.start()
      recognition.current = session
      setListening(true)
    } catch {
      // Already started elsewhere or blocked: the keyboard's mic still works.
    }
  }
  const stop = () => recognition.current?.stop()
  return { supported, listening, interim, start, stop }
}

type WeekClashView = { plan: Plan; commitment: string; suggestion: Suggestion | null }

// "[Plan] clashes with [commitment]. Move to [best window]?" Plans only move on Move.
function WeekClashCard({
  clash,
  onMove,
  onKeep,
}: {
  clash: WeekClashView
  onMove: () => void
  onKeep: () => void
}) {
  const { plan, commitment, suggestion } = clash
  return (
    <div className="question-card week-clash">
      <span>SCHEDULE CONFLICT</span>
      <h3>
        {plan.title} clashes with {commitment}.
        {suggestion ? ` Move to ${suggestion.label}?` : ' Nothing free fits in the next two weeks.'}
      </h3>
      {suggestion && (
        <p>
          {formatPlanTime(suggestion.when)} · {suggestion.reason}
        </p>
      )}
      <div>
        {suggestion && (
          <button className="move-btn" onClick={onMove}>
            Move
          </button>
        )}
        <button onClick={onKeep}>Keep it</button>
      </div>
    </div>
  )
}

type WeekDraft = { reply: WeekReply; base: CurrentWeekItem[]; idPrefix: string }

function MyWeekScreen({
  now,
  commitments,
  onChangeWeek,
  clash,
  onMoveClash,
  onKeepClash,
  moved,
  navigate,
}: {
  now: string
  commitments: Commitment[]
  onChangeWeek: (value: Commitment[]) => void
  clash: WeekClashView | null
  onMoveClash: () => void
  onKeepClash: () => void
  moved?: Plan
  navigate: (view: View) => void
}) {
  const today = datePart(now)
  const [text, setText] = useState('')
  const [reading, setReading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [draft, setDraft] = useState<WeekDraft | null>(null)
  const [answerIndex, setAnswerIndex] = useState<number | null>(null)
  const speech = useSpeechInput((words) =>
    setText((value) =>
      [value.trimEnd(), words].filter(Boolean).join(' ').slice(0, maxWeekTextLength),
    ),
  )

  const addCommitment = () =>
    onChangeWeek([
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

  const read = async () => {
    const request = { text: text.trim(), today, current: commitments.map(toWeekItem) }
    if (!request.text || reading) return
    speech.stop()
    setReading(true)
    setFailed(false)
    try {
      const response = await fetch(parseWeekURL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      })
      if (!response.ok) throw new Error(`Week parsing failed with status ${response.status}`)
      // The server has checked it; checking again keeps a malformed reply off the screen.
      const reply = checkWeekReply(await response.json(), request)
      if (!reply) throw new Error('Week parsing returned an invalid reply')
      setDraft({ reply, base: request.current, idPrefix: `week-${Date.now()}` })
      setAnswerIndex(null)
    } catch {
      setFailed(true)
    } finally {
      setReading(false)
    }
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
        <StatusBar now={now} />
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
              <div className="spark-icon">
                <Icon name="spark" />
              </div>
              <div>
                <span className="mini-label">ONE QUICK QUESTION</span>
                <h3>{question.text}</h3>
              </div>
              <div className="chip-row wrap">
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
              onClick={() => {
                onChangeWeek(preview.week.map(fromWeekItem))
                setDraft(null)
                setText('')
              }}
            >
              Looks right
            </PrimaryButton>
            {waiting && <small className="field-note answer-first">Pick an answer first.</small>}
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
      <StatusBar now={now} />
      <Header title="My week" onBack={() => navigate('home')} />
      <main className="content my-week-content">
        <div>
          <span className="step-label">YOUR USUAL RHYTHM</span>
          <h1>Make space for the things you saved.</h1>
          <p className="intro">Gonna uses these windows to surface plans at useful moments.</p>
        </div>
        {clash && <WeekClashCard clash={clash} onMove={onMoveClash} onKeep={onKeepClash} />}
        {!clash && moved && (
          <PlanConfirmation lead={`Moved ${moved.title} to`} when={moved.when} now={now} />
        )}
        <form
          className="field-group week-tell"
          onSubmit={(event) => {
            event.preventDefault()
            read()
          }}
        >
          <label htmlFor="week-text">Tell me your week, the way you’d say it to a friend.</label>
          <textarea
            id="week-text"
            rows={4}
            maxLength={maxWeekTextLength}
            placeholder={
              commitments.length
                ? 'Or only what changed: “Midterm Thursday 2–4, no gym Wednesday.”'
                : '“Gym Monday to Thursday 6:30 to 7:30, lectures Tuesday and Thursday 9:30 to 12:30…”'
            }
            value={text}
            onChange={(event) => {
              setText(event.target.value)
              setFailed(false)
            }}
            aria-describedby="week-text-note"
            readOnly={reading}
          />
          {speech.supported && (
            <div className="week-voice">
              <MicButton
                active={speech.listening}
                onClick={speech.listening ? speech.stop : speech.start}
              />
              <span className="voice-label">{speech.listening ? 'Listening' : 'Or say it'}</span>
            </div>
          )}
          {speech.listening && (
            <div className="transcript-card">
              <div className="transcript-top">
                <span>Live transcript</span>
                <span className="live-dot">LIVE</span>
              </div>
              <p>{speech.interim || 'Listening…'}</p>
            </div>
          )}
          <small id="week-text-note" className="field-note" aria-live="polite">
            {failed ? 'Couldn’t read that. Try again, or change your week below.' : ''}
          </small>
          <PrimaryButton disabled={!text.trim() || reading}>
            {reading ? 'Reading your week…' : 'Read my week'}
          </PrimaryButton>
        </form>
        <div className="week-summary">
          {commitments
            .filter((item) => isUpcoming(item, today))
            .map((item) => (
              <article className="commitment-row" key={item.id}>
                <span className={`commitment-mark ${item.kind}`} />
                <div>
                  <b>{item.title}</b>
                  <small>{describeCommitment(item, today)}</small>
                </div>
                <button
                  onClick={() => onChangeWeek(commitments.filter(({ id }) => id !== item.id))}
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

function App({
  initialView = 'home',
  sharedReelUrl,
}: {
  initialView?: View
  // From /save?u=, already validated by parseReelLink.
  sharedReelUrl?: string
}) {
  const [view, setView] = useState<View>(
    initialView === 'quick-save' && !sharedReelUrl ? 'save' : initialView,
  )
  // The reel being saved, from /save?u= or the link screen. Cleared once the plan exists.
  const [reelUrl, setReelUrl] = useState(sharedReelUrl ?? '')
  // The just-saved plan the details step (screenshot or name) is filling in.
  const [detailsPlanId, setDetailsPlanId] = useState<string | null>(null)
  // The plan "Next week" (or "Move") just moved; Home says so until you leave it.
  const [movedPlanId, setMovedPlanId] = useState<string | null>(null)
  // After details: the chosen time clashes with them, and a better time to offer.
  const [reschedule, setReschedule] = useState<{
    planId: string
    clash: TimeClash
    suggestion: Suggestion
  } | null>(null)
  // After a week change: plans that now run into it, asked about one at a time on My week.
  const [weekClashes, setWeekClashes] = useState<{ planId: string; commitment: string }[]>([])
  // The plan the last clash prompt moved; My week says so until you leave it.
  const [weekMovedPlanId, setWeekMovedPlanId] = useState<string | null>(null)
  const [commitments, setCommitments] = useStoredState('gonna.commitments', seedCommitments)
  const [plans, setPlans] = useStoredState('gonna.plans', seedPlans, migratePlans)
  const [now, setNow] = useStoredState('gonna.now', seedNow)
  const [selectedPlanId, setSelectedPlanId] = useState(seedPlans[0].id)
  const [extraction, setExtraction] = useState<ReelExtraction>(emptyExtraction)
  const [analysisFailed, setAnalysisFailed] = useState(false)
  const [screenshotPreview, setScreenshotPreview] = useState('')
  // Small JPEG of the analyzed screenshot, kept with the plan. '' when none could be made.
  const [screenshotThumbnail, setScreenshotThumbnail] = useState('')
  const selectedPlan = plans.find(({ id }) => id === selectedPlanId) ?? plans[0] ?? seedPlans[0]
  const detailsPlan = plans.find(({ id }) => id === detailsPlanId)

  useEffect(() => {
    if (view !== 'home') setMovedPlanId(null)
    if (view !== 'week') setWeekMovedPlanId(null)
  }, [view])

  // Once the shared link has been used (or left), drop ?u= so a refresh can't save it twice.
  useEffect(() => {
    if (view !== initialView && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
  }, [initialView, view])

  const openPlan = (id: string) => {
    setSelectedPlanId(id)
    setView('moment')
  }

  const updatePlan = (id: string, changes: Partial<Plan>) =>
    setPlans(plans.map((plan) => (plan.id === id ? { ...plan, ...changes } : plan)))

  // Decision first: the plan exists as soon as a time is picked. Details are optional.
  const saveReel = ({ when, freeUntil }: WhenChoice) => {
    if (!reelUrl) return
    const plan: Plan = {
      id: `reel-${Date.now()}`,
      title: savedPlaceholderTitle,
      type: '',
      area: '',
      detail: '',
      when,
      freeUntil,
      pushCount: 0,
      outcome: 'planned',
      image: '',
      reelUrl,
      savedAt: now,
    }
    setPlans([...plans, plan])
    setSelectedPlanId(plan.id)
    setDetailsPlanId(plan.id)
    setReelUrl('')
    setView('details')
  }

  // The confirmation was shown right after "Save the plan"; the notification waits for the
  // check-in window (see setDemoNow).
  const finishDetails = (changes?: Partial<Plan>) => {
    if (detailsPlan && changes) updatePlan(detailsPlan.id, changes)
    setDetailsPlanId(null)
    setView('home')
  }

  const saveDetails = (values: EditableExtraction) => {
    if (!detailsPlan) return
    const details: Partial<Plan> = {
      title: values.name.trim() || detailsPlan.title,
      type: values.type.trim(),
      area: values.area.trim(),
      hours: values.hours.trim(),
      detail: [values.hours.trim(), values.cost.trim(), values.dates.trim()]
        .filter(Boolean)
        .join(' · '),
      image: screenshotThumbnail || detailsPlan.image,
    }
    const plan = { ...detailsPlan, ...details }
    // Only if the chosen time clashes with what the details say: offer the best fitting time.
    const others = otherPlans(plans, plan.id)
    const hours = parseOpenHours(plan.hours)
    const clash = findTimeClash({ ...plan, hours, commitments, plans: others })
    const better =
      clash &&
      suggestTimes({ now, commitments, plans: others, type: plan.type, hours, count: 1 })[0]
    if (clash && better) {
      updatePlan(plan.id, details)
      setDetailsPlanId(null)
      setReschedule({ planId: plan.id, clash, suggestion: better })
      setView('reschedule')
      return
    }
    finishDetails(details)
  }

  const moveToSuggestion = () => {
    if (!reschedule) return
    updatePlan(reschedule.planId, {
      when: reschedule.suggestion.when,
      freeUntil: reschedule.suggestion.freeUntil,
    })
    setMovedPlanId(reschedule.planId)
    setReschedule(null)
    setView('home')
  }

  // Every week change (parse-week's "Looks right", Remove, Add) goes through here, so any plan
  // it now clashes with is asked about. Nothing moves without "Move".
  const changeWeek = (next: Commitment[]) => {
    const found = findNewClashes({ now, before: commitments, after: next, plans })
    setCommitments(next)
    setWeekMovedPlanId(null)
    setWeekClashes((queue) => [
      ...queue.filter(({ planId }) => !found.some(({ plan }) => plan.id === planId)),
      ...found.map(({ plan, commitment }) => ({ planId: plan.id, commitment: commitment.title })),
    ])
  }

  const weekClash: WeekClashView | null = (() => {
    for (const { planId, commitment } of weekClashes) {
      const plan = plans.find(({ id }) => id === planId)
      if (!plan || plan.outcome !== 'planned' || !plan.when) continue
      const suggestion =
        suggestTimes({
          now,
          commitments,
          plans: otherPlans(plans, plan.id),
          type: plan.type,
          hours: parseOpenHours(plan.hours),
          count: 1,
        })[0] ?? null
      return { plan, commitment, suggestion }
    }
    return null
  })()

  const answerWeekClash = (move: boolean) => {
    if (!weekClash) return
    const { plan, suggestion } = weekClash
    if (move && suggestion) {
      updatePlan(plan.id, { when: suggestion.when, freeUntil: suggestion.freeUntil })
      setWeekMovedPlanId(plan.id)
    } else setWeekMovedPlanId(null)
    setWeekClashes((queue) => queue.filter(({ planId }) => planId !== plan.id))
  }

  // Records an outcome and when (for Home's "This month"). Returns the updated plans.
  const recordOutcome = (id: string, outcome: PlanOutcome) => {
    const next = plans.map((plan) =>
      plan.id === id ? { ...plan, outcome, resolvedAt: now } : plan,
    )
    setPlans(next)
    return next
  }

  // Going / Not anymore on the moment card, and Let it go on "Still want this?".
  const resolvePlan = (outcome: PlanOutcome) => {
    recordOutcome(selectedPlan.id, outcome)
    setView('home')
  }

  // "Did you make it?": record it, then ask about the day's next plan, if any.
  const answerCheckIn = (outcome: 'went' | 'not-this-time') => {
    const next = findCheckInPlan(recordOutcome(selectedPlan.id, outcome), now)
    if (next) setSelectedPlanId(next.id)
    else setView('home')
  }

  // "Next week": the first free window that fits the plan, at least 7 days after its time or
  // now, whichever is later (so a plan that already passed doesn't land in the past again).
  const pushPlan = () => {
    const week = 7 * 24 * 60
    const next = nextWeekTime({
      now,
      commitments,
      plans: otherPlans(plans, selectedPlan.id),
      when: selectedPlan.when,
      type: selectedPlan.type,
      hours: parseOpenHours(selectedPlan.hours),
    })
    let when = next?.when
    if (!when) {
      // Nothing fits in the two weeks after that: same time, a week (or more) later.
      const base = selectedPlan.when && selectedPlan.when > now ? selectedPlan.when : now
      const earliest = addMinutes(base, week)
      when = selectedPlan.when ?? earliest
      while (when < earliest) when = addMinutes(when, week)
    }
    updatePlan(selectedPlan.id, {
      when,
      freeUntil: next?.freeUntil,
      pushCount: selectedPlan.pushCount + 1,
    })
    setMovedPlanId(selectedPlan.id)
    setView('home')
  }

  // Moving the demo clock into a plan's check-in window is what brings up the notification;
  // to 8 PM or later on a plan's day, "Did you make it?".
  const setDemoNow = (value: string) => {
    setNow(value)
    const due = findDuePlan(plans, value)
    const checkIn = due ? undefined : findCheckInPlan(plans, value)
    if (due) {
      setSelectedPlanId(due.id)
      setView('lock')
    } else if (checkIn) {
      setSelectedPlanId(checkIn.id)
      setView('checkin')
    } else if (view === 'lock' || view === 'checkin') {
      setView('home')
    }
  }

  const resetDemo = () => {
    setCommitments(seedCommitments)
    setPlans(seedPlans)
    setNow(seedNow)
    setSelectedPlanId(seedPlans[0].id)
    setDetailsPlanId(null)
    setMovedPlanId(null)
    setReschedule(null)
    setWeekClashes([])
    setWeekMovedPlanId(null)
    setReelUrl('')
    setView('home')
  }

  const renderView = () => {
    switch (view) {
      case 'week':
        return (
          <MyWeekScreen
            now={now}
            commitments={commitments}
            onChangeWeek={changeWeek}
            clash={weekClash}
            onMoveClash={() => answerWeekClash(true)}
            onKeepClash={() => answerWeekClash(false)}
            moved={plans.find(({ id }) => id === weekMovedPlanId)}
            navigate={setView}
          />
        )
      case 'save':
        return (
          <SaveScreen
            now={now}
            initialLink={reelUrl}
            onContinue={(link) => {
              setReelUrl(link)
              setView('quick-save')
            }}
            onBack={() => {
              setReelUrl('')
              setView('home')
            }}
          />
        )
      case 'quick-save':
        if (!reelUrl) break
        return (
          <QuickSaveScreen
            now={now}
            reelUrl={reelUrl}
            suggestions={suggestTimes({ now, commitments, plans })}
            weekend={suggestThisWeekend({ now, commitments, plans })}
            onSave={saveReel}
            onBack={() => setView('save')}
          />
        )
      case 'reschedule': {
        const plan = reschedule && plans.find(({ id }) => id === reschedule.planId)
        if (!reschedule || !plan) break
        return (
          <RescheduleScreen
            now={now}
            plan={plan}
            clash={reschedule.clash}
            suggestion={reschedule.suggestion}
            onMove={moveToSuggestion}
            onKeep={() => {
              setReschedule(null)
              setView('home')
            }}
          />
        )
      }
      case 'details':
        if (!detailsPlan) break
        return (
          <DetailsScreen
            now={now}
            plan={detailsPlan}
            onScreenshot={() => setView('add-screenshot')}
            onName={(name) => finishDetails({ title: name })}
            onSkip={() => finishDetails()}
          />
        )
      case 'add-screenshot':
        if (!detailsPlan) break
        return (
          <ScreenshotScreen
            navigate={setView}
            now={now}
            plan={detailsPlan}
            onAnalyzed={(result, failed, preview, thumbnail) => {
              setExtraction(result)
              setAnalysisFailed(failed)
              setScreenshotPreview(preview)
              setScreenshotThumbnail(thumbnail)
            }}
          />
        )
      case 'confirm':
        if (!detailsPlan) break
        return (
          <ConfirmScreen
            navigate={setView}
            now={now}
            onSave={saveDetails}
            extraction={extraction}
            analysisFailed={analysisFailed}
            screenshotPreview={screenshotPreview}
          />
        )
      case 'lock':
        return (
          <LockScreen navigate={setView} now={now} plan={selectedPlan} commitments={commitments} />
        )
      case 'checkin':
        if (selectedPlan.outcome !== 'planned' || !selectedPlan.when) break
        return (
          <CheckInScreen
            now={now}
            plan={{ ...selectedPlan, when: selectedPlan.when }}
            onAnswer={answerCheckIn}
            onAvatar={() => setView('week')}
          />
        )
      case 'moment':
        if (asksStillWant(selectedPlan))
          return (
            <StillWantScreen
              now={now}
              plan={selectedPlan}
              cleared={monthStats(plans, now).cleared}
              onKeep={() => updatePlan(selectedPlan.id, { keptAtPush: selectedPlan.pushCount })}
              onLetGo={() => resolvePlan('released')}
              onAvatar={() => setView('week')}
            />
          )
        return (
          <MomentScreen
            plan={selectedPlan}
            now={now}
            commitments={commitments}
            navigate={setView}
            onOutcome={resolvePlan}
            onPush={pushPlan}
          />
        )
    }
    return (
      <HomeScreen
        now={now}
        plans={plans}
        openPlan={openPlan}
        navigate={setView}
        movedPlan={plans.find(({ id }) => id === movedPlanId)}
      />
    )
  }

  return (
    <div className="demo-stage">
      <div className="phone-frame">
        {renderView()}
        <DemoClock now={now} setNow={setDemoNow} onReset={resetDemo} />
      </div>
      <div className="desktop-note">
        <b>Gonna</b>
        <span>Save the plan, not just the reel.</span>
      </div>
    </div>
  )
}

export default App
