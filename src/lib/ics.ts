// "Add to calendar": one plan as an iCalendar (.ics) event the phone's own calendar can
// remind about, since a web app can't wake a closed phone. Pure apart from the device's time
// zone (local plan times become UTC); unit-tested in ics.test.ts.
//
// The event's UID never changes for a plan, and SEQUENCE goes up each time the plan moves,
// so a calendar that understands updates can replace the old event. A downloaded file still
// can't change an event by itself, so the app also says to delete the old one by hand.

import { planMinutes } from './free-time.ts'

export type CalendarPlan = {
  id: string
  title: string
  type: string
  area: string
  reelUrl: string
  when: string
  calendarSequence?: number
}

// Minutes before the start that the calendar's alarm fires (the same as the check-in).
export const alarmMinutes = 30

// "YYYY-MM-DDTHH:MM" on this device's clock → "YYYYMMDDTHHMMSSZ" in UTC.
export function utcStamp(local: string) {
  const [date, time] = local.split('T')
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  return compact(new Date(year, month - 1, day, hour, minute))
}

const compact = (date: Date) =>
  date
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z')
    .replace(/[-:]/g, '')

const plusMinutes = (stamp: string, minutes: number) => {
  const [, y, mo, d, h, mi] = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/.exec(stamp)!.map(Number)
  return compact(new Date(Date.UTC(y, mo - 1, d, h, mi) + minutes * 60_000))
}

// Text values: backslash, semicolon, comma and line breaks are escaped (RFC 5545 3.3.11).
export const escapeText = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')

// Lines longer than 75 bytes continue on the next line after a space (RFC 5545 3.1),
// without splitting a character.
export function foldLine(line: string) {
  const encoder = new TextEncoder()
  const parts: string[] = []
  let current = ''
  let size = 0
  for (const char of line) {
    const bytes = encoder.encode(char).length
    const limit = parts.length ? 74 : 75
    if (size + bytes > limit) {
      parts.push(current)
      current = ''
      size = 0
    }
    current += char
    size += bytes
  }
  parts.push(current)
  return parts.join('\r\n ')
}

export const planLink = (origin: string, id: string) =>
  `${origin.replace(/\/$/, '')}/plan/${encodeURIComponent(id)}`

export const calendarUid = (id: string) => `${id}@gonna`

// The .ics text for one plan. `origin` is the address the plan was saved on (its link only
// works there, since plans stay on the device); `now` is the DTSTAMP, as a Date.
export function buildIcs(plan: CalendarPlan, origin: string, now: Date) {
  const start = utcStamp(plan.when)
  const notes = [`Reel: ${plan.reelUrl}`, `Plan in Gonna: ${planLink(origin, plan.id)}`]
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Gonna//Add to calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${calendarUid(plan.id)}`,
    `SEQUENCE:${plan.calendarSequence ?? 0}`,
    `DTSTAMP:${compact(now)}`,
    `DTSTART:${start}`,
    `DTEND:${plusMinutes(start, planMinutes(plan.type))}`,
    `SUMMARY:${escapeText(plan.title)}`,
    ...(plan.area.trim() ? [`LOCATION:${escapeText(plan.area.trim())}`] : []),
    `DESCRIPTION:${escapeText(notes.join('\n'))}`,
    `URL:${planLink(origin, plan.id)}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(plan.title)}`,
    `TRIGGER:-PT${alarmMinutes}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
  return `${lines.map(foldLine).join('\r\n')}\r\n`
}

// "gonna-taco-spot.ics"
export const icsFileName = (title: string) =>
  `gonna-${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'plan'
  }.ics`
