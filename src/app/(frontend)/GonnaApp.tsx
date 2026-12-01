'use client'

import Image from 'next/image'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
} from 'react'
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

// The seed week is a made-up student's week (src/lib/my-week.ts), shared with the tests.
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

// The way into My week from every screen: a labeled button, not an avatar.
function WeekButton({ onClick, dark = false }: { onClick: () => void; dark?: boolean }) {
  return (
    <button type="button" className={`week-btn ${dark ? 'on-dark' : ''}`} onClick={onClick}>
      <Icon name="calendar" size={18} />
      My week
    </button>
  )
}

function Header({
  title,
  onBack,
  onWeek,
}: {
  title?: string
  onBack?: () => void
  // Left out on My week itself.
  onWeek?: () => void
}) {
  return (
    <header className="app-header">
      {onBack ? (
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Go back">
          <Icon name="back" />
        </button>
      ) : (
        <div className="wordmark">
          gonna<span>.</span>
        </div>
      )}
      {title ? <span className="header-title">{title}</span> : <span />}
      {onWeek ? <WeekButton onClick={onWeek} /> : <span />}
    </header>
  )
}

function PrimaryButton({
  children,
  onClick,
  icon,
  disabled,
  describedBy,
}: {
  children: ReactNode
  onClick?: () => void
  icon?: IconName
  disabled?: boolean
  // The id of the line saying why it's disabled, or what happens next.
  describedBy?: string
}) {
  return (
    <button
      className="primary-btn"
      onClick={onClick}
      disabled={disabled}
      aria-describedby={describedBy}
    >
      {children}
      {icon && <Icon name={icon} />}
    </button>
  )
}

// One short message at a time: a confirmation ("Week updated.") or, after something is
// removed, the same with Undo. The region is always there so screen readers announce it.
type Toast = { id: number; message: string; undo?: () => void }

function ToastRegion({ toast, onClose }: { toast: Toast | null; onClose: () => void }) {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (!toast || paused) return
    const timer = setTimeout(onClose, toast.undo ? 5000 : 3000)
    return () => clearTimeout(timer)
  }, [toast, paused, onClose])
  useEffect(() => setPaused(false), [toast])
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast && (
        <div
          className="toast"
          key={toast.id}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          <span>{toast.message}</span>
          {toast.undo && (
            <button type="button" className="toast-undo" onClick={toast.undo}>
              Undo
            </button>
          )}
        </div>
      )}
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
  onWeek,
}: {
  now: string
  plans: Plan[]
  openPlan: (id: string) => void
  navigate: (view: View) => void
  onWeek: () => void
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
      <Header onWeek={onWeek} />
      <main className="content home-content has-bottom-action">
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
  onWeek,
}: {
  now: string
  initialLink: string
  onContinue: (reelUrl: string) => void
  onBack: () => void
  onWeek: () => void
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
      <StatusBar now={now} />
      <Header title="Save a reel" onBack={onBack} onWeek={onWeek} />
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

// Optional, after the plan is saved: a screenshot Gonna reads to fill in the details.
function ScreenshotScreen({
  navigate,
  now,
  plan,
  onAnalyzed,
  onWeek,
}: {
  navigate: (view: View) => void
  now: string
  plan: Plan
  onWeek: () => void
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
      <Header title="Add details" onBack={() => navigate('details')} onWeek={onWeek} />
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

function DetailsScreen({
  now,
  plan,
  onScreenshot,
  onName,
  onSkip,
  onWeek,
}: {
  now: string
  plan: Plan
  onScreenshot: () => void
  onName: (name: string) => void
  onSkip: () => void
  onWeek: () => void
}) {
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onWeek={onWeek} />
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
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  setNaming(false)
                  setName('')
                }}
              >
                Cancel
              </button>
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
        <button className="text-link" onClick={onSkip}>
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
  onWeek,
}: {
  now: string
  plan: Plan
  clash: TimeClash
  suggestion: Suggestion
  onMove: () => void
  onKeep: () => void
  onWeek: () => void
}) {
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onWeek={onWeek} />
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
  onWeek,
}: {
  onWeek: () => void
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
      <Header
        title="Check the details"
        onBack={() => navigate('add-screenshot')}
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
        <div className="lock-icon" aria-hidden="true">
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
        <button type="button" className="text-link on-dark" onClick={() => navigate('home')}>
          Not now
        </button>
      </main>
      <div className="lock-actions" aria-hidden="true">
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
  onWeek,
}: {
  plan: Plan
  now: string
  commitments: Commitment[]
  onOutcome: (outcome: PlanOutcome) => void
  onPush: () => void
  navigate: (view: View) => void
  onWeek: () => void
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
          <div className="moment-top-actions">
            <WeekButton onClick={onWeek} dark />
            <button type="button" className="moment-close" onClick={() => navigate('home')}>
              Close
            </button>
          </div>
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
          <a
            className="text-link on-dark"
            href={reelHref(plan)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open original reel <Icon name="arrow" size={16} />
          </a>
        </div>
        <div className="moment-actions">
          <button className="primary-btn" onClick={() => onOutcome('went')}>
            Going <Icon name="arrow" />
          </button>
          <div>
            <button className="outline-btn on-dark" onClick={onPush}>
              Next week
            </button>
            <button className="outline-btn on-dark" onClick={() => onOutcome('released')}>
              Not anymore
            </button>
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
  onLater,
  onWeek,
}: {
  now: string
  plan: Plan & { when: string }
  onAnswer: (outcome: 'went' | 'not-this-time') => void
  // "Not now": back Home, nothing recorded.
  onLater: () => void
  onWeek: () => void
}) {
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onWeek={onWeek} />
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
          <button className="text-link" onClick={onLater}>
            Not now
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
  onLater,
  onWeek,
}: {
  now: string
  plan: Plan
  cleared: number // plans let go this month
  onKeep: () => void
  onLetGo: () => void
  // "Decide later": back Home, nothing recorded.
  onLater: () => void
  onWeek: () => void
}) {
  const since = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }).format(
    parseLocal(plan.savedAt),
  )
  const name = plan.title === savedPlaceholderTitle ? 'This reel' : plan.title
  return (
    <div className="screen">
      <StatusBar now={now} />
      <Header onWeek={onWeek} />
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
        <button className="text-link" onClick={onLater}>
          Decide later
        </button>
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
  // A block's label shows only where it fits; the list below names every block.
  const grid = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    grid.current?.querySelectorAll<HTMLElement>('.event').forEach((block) => {
      delete block.dataset.clipped
      if (block.scrollWidth > block.clientWidth + 1) block.dataset.clipped = 'true'
    })
  })
  return (
    <div className="week-grid drawn" role="img" aria-label="Your week at a glance" ref={grid}>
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
  onstart?: (() => void) | null
  onaudiostart?: (() => void) | null
  onend: (() => void) | null
  onerror: ((event?: { error?: string }) => void) | null
  start: () => void
  stop: () => void
  abort?: () => void
}
const speechRecognition = () => {
  const speechWindow = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
  }
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition ?? null
}

// Errors that mean the mic can't be used here (permission denied, no mic): type instead.
const blockingSpeechErrors = new Set(['not-allowed', 'service-not-allowed', 'audio-capture'])

// Sessions in a row that heard nothing (failing to start, or ~8 s of silence each) before
// the mic gives up and stops listening.
const maxEmptySpeechSessions = 3
// How long stop waits for the browser to finish before closing the session itself.
const speechStopTimeout = 1500

// A mic with a live transcript. `supported` is null until the page has loaded (the server
// can't know), then whether the browser has speech recognition. `blocked` once the mic was
// refused or is missing. `ready` once the mic is really capturing, so words said before
// then aren't silently lost.
//
// Browsers end a recognition session on their own (after a pause, after about a minute,
// on a network blip). Until the person taps stop, a new session picks up where the last
// one ended, and words still in progress when a session ends are kept.
function useSpeechInput(onWords: (words: string) => void) {
  const [supported, setSupported] = useState<boolean | null>(null)
  const [blocked, setBlocked] = useState(false)
  const [listening, setListening] = useState(false)
  const [ready, setReady] = useState(false)
  const [interim, setInterim] = useState('')
  const recognition = useRef<SpeechRecognitionLike | null>(null)
  // From start until stop is tapped (or the mic gives up).
  const wanted = useRef(false)
  // Words heard but not final yet.
  const pending = useRef('')
  const onWordsRef = useRef(onWords)
  onWordsRef.current = onWords
  useEffect(() => {
    setSupported(!!speechRecognition())
    return () => {
      wanted.current = false
      const session = recognition.current
      recognition.current = null
      if (session?.abort) session.abort()
      else session?.stop()
    }
  }, [])

  // Keep what's still in progress, then stop listening.
  const finish = () => {
    if (pending.current) onWordsRef.current(pending.current)
    pending.current = ''
    wanted.current = false
    recognition.current = null
    setListening(false)
    setReady(false)
    setInterim('')
  }

  // Starts one browser session; false if the browser refused to start it.
  const listen = (Recognition: new () => SpeechRecognitionLike, emptySessions: number) => {
    const session = new Recognition()
    session.continuous = true
    session.interimResults = true
    session.lang = 'en-US'
    // Results already written down, by index: a result reported final twice (Chrome on
    // Android does this) is only written once.
    const written = new Set<number>()
    let heard = false
    let error = ''
    const current = () => recognition.current === session
    const capturing = () => {
      if (current()) setReady(true)
    }
    session.onstart = capturing
    session.onaudiostart = capturing
    session.onresult = (event) => {
      if (!current()) return
      heard = true
      setReady(true)
      const inProgress: string[] = []
      for (let index = event.resultIndex; index < event.results.length; index++) {
        const result = event.results[index]
        const words = result[0].transcript.trim()
        if (!result.isFinal) {
          if (words) inProgress.push(words)
        } else if (!written.has(index)) {
          written.add(index)
          if (words) onWordsRef.current(words)
        }
      }
      pending.current = inProgress.join(' ')
      setInterim(pending.current)
    }
    session.onerror = (event) => {
      error = event?.error ?? ''
      if (blockingSpeechErrors.has(error)) setBlocked(true)
    }
    session.onend = () => {
      if (!current()) return
      if (pending.current) onWordsRef.current(pending.current)
      pending.current = ''
      setInterim('')
      const empty = heard ? 0 : emptySessions + 1
      const goOn =
        wanted.current && !blockingSpeechErrors.has(error) && empty < maxEmptySpeechSessions
      if (!goOn || !listen(Recognition, empty)) finish()
    }
    try {
      session.start()
    } catch {
      return false
    }
    recognition.current = session
    return true
  }

  const start = () => {
    const Recognition = speechRecognition()
    if (!Recognition || recognition.current) return
    wanted.current = true
    pending.current = ''
    setReady(false)
    if (listen(Recognition, 0)) setListening(true)
    else {
      // Blocked before it began: type instead.
      wanted.current = false
      setBlocked(true)
    }
  }
  const stop = () => {
    wanted.current = false
    const session = recognition.current
    if (!session) return
    session.stop()
    // The browser normally sends the last words and ends; don't stay stuck if it doesn't.
    setTimeout(() => {
      if (recognition.current !== session) return
      session.abort?.()
      finish()
    }, speechStopTimeout)
  }
  return { supported, blocked, listening, ready, interim, start, stop }
}

type WeekClashView = { plan: Plan; commitment: string; suggestion: Suggestion | null }

// "[Plan] clashes with [commitment]. Move to [best window]?" Plans only move on Move.
// It takes focus when it appears, so it's read out and in view.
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
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView({ block: 'nearest' })
  }, [plan.id])
  return (
    <section className="question-card week-clash" aria-labelledby="week-clash-title">
      <span>SCHEDULE CONFLICT</span>
      <h3 id="week-clash-title" ref={heading} tabIndex={-1}>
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
          <button className="primary-btn" onClick={onMove}>
            Move
          </button>
        )}
        <button className="outline-btn on-dark" onClick={onKeep}>
          Keep my time
        </button>
      </div>
    </section>
  )
}

type WeekDraft = { reply: WeekReply; base: CurrentWeekItem[]; idPrefix: string }

function MyWeekScreen({
  now,
  commitments,
  onApply,
  onRemove,
  onAdd,
  clash,
  onMoveClash,
  onKeepClash,
  onBack,
}: {
  now: string
  commitments: Commitment[]
  // "Looks right" on what parse-week heard.
  onApply: (value: Commitment[]) => void
  onRemove: (item: Commitment) => void
  onAdd: (item: Commitment) => void
  clash: WeekClashView | null
  onMoveClash: () => void
  onKeepClash: () => void
  onBack: () => void
}) {
  const today = datePart(now)
  const [text, setText] = useState('')
  const [reading, setReading] = useState(false)
  const [failed, setFailed] = useState(false)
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
      id: `commitment-${Date.now()}`,
      title: 'Study block',
      days: [parseLocal(now).getDay()],
      start: '16:00',
      end: '17:00',
      kind: 'class',
    })

  const read = async () => {
    const request = { text: text.trim(), today, current: commitments.map(toWeekItem) }
    if (!request.text || reading || speech.listening) return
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
      <StatusBar now={now} />
      <Header title="My week" onBack={onBack} />
      <main className="content my-week-content">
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
                  setFailed(false)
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
            {failed ? 'Couldn’t read that. Try again, or change your week below.' : ''}
          </small>
          <div className="action-stack">
            <PrimaryButton
              disabled={!text.trim() || reading || speech.listening}
              describedBy={readHint ? 'read-hint' : undefined}
            >
              {reading ? 'Reading your week…' : 'Read my week'}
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
  const pill = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => setDraft(now), [now])
  // Focus moves into the sheet when it opens and back to the pill when it closes; Escape
  // closes it.
  const close = () => {
    setOpen(false)
    pill.current?.focus()
  }
  useEffect(() => {
    if (open) sheet.current?.querySelector('input')?.focus()
  }, [open])

  return (
    <>
      <div className="demo-controls">
        <button
          ref={pill}
          className="demo-clock"
          onClick={() => setOpen(true)}
          aria-label={`Demo clock: ${formatPlanTime(now)}. Change`}
        >
          <Icon name="clock" size={16} /> {formatPlanTime(now)}
        </button>
      </div>
      {open && (
        <div className="clock-backdrop" role="presentation" onClick={close}>
          <section
            ref={sheet}
            className="clock-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="clock-title"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.key === 'Escape' && close()}
          >
            <div className="clock-sheet-head">
              <div>
                <span className="step-label">DEMO CLOCK</span>
                <h2 id="clock-title">Choose “now”</h2>
              </div>
              <button className="close-btn" onClick={close} aria-label="Close demo clock">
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
                close()
              }}
            >
              Set demo time
            </PrimaryButton>
            <button
              className="text-link reset-demo"
              onClick={() => {
                onReset()
                close()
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
  // Where My week's back button returns to (it opens from every screen).
  const [weekFrom, setWeekFrom] = useState<View>('home')
  // The reel being saved, from /save?u= or the link screen. Cleared once the plan exists.
  const [reelUrl, setReelUrl] = useState(sharedReelUrl ?? '')
  // The just-saved plan the details step (screenshot or name) is filling in.
  const [detailsPlanId, setDetailsPlanId] = useState<string | null>(null)
  // After details: the chosen time clashes with them, and a better time to offer.
  const [reschedule, setReschedule] = useState<{
    planId: string
    clash: TimeClash
    suggestion: Suggestion
  } | null>(null)
  // After a week change: plans that now run into it, asked about one at a time on My week.
  const [weekClashes, setWeekClashes] = useState<{ planId: string; commitment: string }[]>([])
  const [commitments, setCommitments] = useStoredState('gonna.commitments', seedCommitments)
  const [plans, setPlans] = useStoredState('gonna.plans', seedPlans, migratePlans)
  const [now, setNow] = useStoredState('gonna.now', seedNow)
  const [selectedPlanId, setSelectedPlanId] = useState(seedPlans[0].id)
  const [extraction, setExtraction] = useState<ReelExtraction>(emptyExtraction)
  const [analysisFailed, setAnalysisFailed] = useState(false)
  const [screenshotPreview, setScreenshotPreview] = useState('')
  // Small JPEG of the analyzed screenshot, kept with the plan. '' when none could be made.
  const [screenshotThumbnail, setScreenshotThumbnail] = useState('')
  // One message at a time; a new one replaces the last.
  const [toast, setToast] = useState<Toast | null>(null)
  const selectedPlan = plans.find(({ id }) => id === selectedPlanId) ?? plans[0] ?? seedPlans[0]
  const detailsPlan = plans.find(({ id }) => id === detailsPlanId)
  const frame = useRef<HTMLDivElement>(null)

  const say = (message: string, undo?: () => void) =>
    setToast({
      id: Date.now(),
      message,
      undo:
        undo &&
        (() => {
          undo()
          setToast({ id: Date.now(), message: 'Undone.' })
        }),
    })
  const closeToast = useCallback(() => setToast(null), [])

  // Once the shared link has been used (or left), drop ?u= so a refresh can't save it twice.
  useEffect(() => {
    if (view !== initialView && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
  }, [initialView, view])

  // When the phone keyboard opens, keep the focused field in view above it.
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const onFocus = (event: FocusEvent) => {
      const target = event.target as HTMLElement
      if (!target.matches('input:not([type=file]), textarea')) return
      setTimeout(() => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
      }, 300)
    }
    element.addEventListener('focusin', onFocus)
    return () => element.removeEventListener('focusin', onFocus)
  }, [])

  const openWeek = () => {
    if (view !== 'week') setWeekFrom(view)
    setView('week')
  }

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
  const finishDetails = (changes?: Partial<Plan>, message?: string) => {
    if (detailsPlan && changes) updatePlan(detailsPlan.id, changes)
    setDetailsPlanId(null)
    setView('home')
    if (message) say(message)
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
    finishDetails(details, 'Details saved.')
  }

  const moveToSuggestion = () => {
    if (!reschedule) return
    const plan = plans.find(({ id }) => id === reschedule.planId)
    updatePlan(reschedule.planId, {
      when: reschedule.suggestion.when,
      freeUntil: reschedule.suggestion.freeUntil,
    })
    setReschedule(null)
    setView('home')
    say(`Moved ${plan?.title ?? 'it'} to ${formatPlanTime(reschedule.suggestion.when)}.`)
  }

  // Every week change (parse-week's "Looks right", Remove, Add) goes through here, so any plan
  // it now clashes with is asked about. Nothing moves without "Move".
  const changeWeek = (next: Commitment[]) => {
    const found = findNewClashes({ now, before: commitments, after: next, plans })
    setCommitments(next)
    setWeekClashes((queue) => [
      ...queue.filter(({ planId }) => !found.some(({ plan }) => plan.id === planId)),
      ...found.map(({ plan, commitment }) => ({ planId: plan.id, commitment: commitment.title })),
    ])
  }

  // Remove, with Undo: puts it back where it was.
  const removeCommitment = (item: Commitment) => {
    const index = commitments.findIndex(({ id }) => id === item.id)
    changeWeek(commitments.filter(({ id }) => id !== item.id))
    say(`Removed ${item.title}.`, () =>
      setCommitments((current) =>
        current.some(({ id }) => id === item.id)
          ? current
          : [...current.slice(0, index), item, ...current.slice(index)],
      ),
    )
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
      say(`Moved ${plan.title} to ${formatPlanTime(suggestion.when)}.`)
    }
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

  // Going / Not anymore on the moment card, and Let it go on "Still want this?". Letting go
  // can be undone for a few seconds: the plan comes back as it was.
  const resolvePlan = (outcome: PlanOutcome) => {
    const { id, title, outcome: before, resolvedAt } = selectedPlan
    recordOutcome(id, outcome)
    setView('home')
    if (outcome === 'released')
      say(`Let go of ${title}.`, () =>
        setPlans((current) =>
          current.map((plan) =>
            plan.id === id ? { ...plan, outcome: before, resolvedAt } : plan,
          ),
        ),
      )
    else if (outcome === 'went') say(`Marked as going: ${title}.`)
  }

  // "Did you make it?": record it, then ask about the day's next plan, if any.
  const answerCheckIn = (outcome: 'went' | 'not-this-time') => {
    const next = findCheckInPlan(recordOutcome(selectedPlan.id, outcome), now)
    say(outcome === 'went' ? 'Saved. Glad you went.' : 'Saved. Not this time.')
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
    setView('home')
    say(`Moved ${selectedPlan.title} to ${formatPlanTime(when)}.`)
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
    setReschedule(null)
    setWeekClashes([])
    setReelUrl('')
    setToast(null)
    setView('home')
  }

  const renderView = () => {
    switch (view) {
      case 'week':
        return (
          <MyWeekScreen
            now={now}
            commitments={commitments}
            onApply={(next) => {
              changeWeek(next)
              say('Week updated.')
            }}
            onRemove={removeCommitment}
            onAdd={(item) => {
              changeWeek([...commitments, item])
              say('Added a study block today.')
            }}
            clash={weekClash}
            onMoveClash={() => answerWeekClash(true)}
            onKeepClash={() => answerWeekClash(false)}
            onBack={() => setView(weekFrom === 'week' ? 'home' : weekFrom)}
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
            onWeek={openWeek}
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
            onWeek={openWeek}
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
              say(plan.when ? `Saved for ${formatPlanTime(plan.when)}.` : 'Saved.')
            }}
            onWeek={openWeek}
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
            onName={(name) => finishDetails({ title: name }, `Saved as “${name}”.`)}
            onSkip={() => finishDetails()}
            onWeek={openWeek}
          />
        )
      case 'add-screenshot':
        if (!detailsPlan) break
        return (
          <ScreenshotScreen
            navigate={setView}
            now={now}
            plan={detailsPlan}
            onWeek={openWeek}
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
            onWeek={openWeek}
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
            onLater={() => setView('home')}
            onWeek={openWeek}
          />
        )
      case 'moment':
        if (asksStillWant(selectedPlan))
          return (
            <StillWantScreen
              now={now}
              plan={selectedPlan}
              cleared={monthStats(plans, now).cleared}
              onKeep={() => {
                updatePlan(selectedPlan.id, { keptAtPush: selectedPlan.pushCount })
                say(`Kept ${selectedPlan.title}.`)
              }}
              onLetGo={() => resolvePlan('released')}
              onLater={() => setView('home')}
              onWeek={openWeek}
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
            onWeek={openWeek}
          />
        )
    }
    return (
      <HomeScreen
        now={now}
        plans={plans}
        openPlan={openPlan}
        navigate={setView}
        onWeek={openWeek}
      />
    )
  }

  return (
    <div className="demo-stage">
      <div className="phone-frame" ref={frame}>
        {renderView()}
        <ToastRegion toast={toast} onClose={closeToast} />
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
