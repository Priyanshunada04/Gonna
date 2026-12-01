// parse-week: the prompt, JSON schema and checks for POST /api/parse-week, and applying its
// reply to a week. Pure and dependency-free, so the route, the app and the unit tests
// (parse-week.test.ts) share it.
//
// The route asks Claude to read how someone describes their week. Claude's reply is either a
// whole week (`replace`) or changes to the current one (`update`), plus at most one question
// with three answers. Each answer carries the change it makes, so answering needs no second
// call. `checkWeekReply` rejects any reply that guesses: every time must be written in the
// text (or already be in the current week), and a vague time comes back empty with a
// question about it.

import { addDays, minutesOf, weekdayOf } from './free-time.ts'
import type { CommitmentType } from './my-week.ts'

export const commitmentTypes = ['class', 'shift', 'gym', 'study', 'other'] as const
export const questionKinds = ['time', 'label', 'repeat'] as const
export const maxWeekTextLength = 2000
export const maxWeekItems = 40
// One-off dates and skipped dates must fall within this many days from today.
export const weekChangeDays = 14

// A commitment as parse-week sees it. `date` is '' for one that repeats every week, or the
// "YYYY-MM-DD" of a one-off. `skip` lists dates a repeating one doesn't happen.
export type WeekItem = {
  title: string
  type: CommitmentType
  days: number[]
  start: string
  end: string
  date: string
  skip: string[]
}
export type CurrentWeekItem = WeekItem & { id: string }

// What an answer sets on the question's target. '' / [] / false leave a field alone; `skip`
// adds dates; `remove` drops the item.
export type WeekAnswer = {
  label: string
  title: string
  type: CommitmentType | ''
  start: string
  end: string
  days: number[]
  skip: string[]
  remove: boolean
}
export type WeekQuestion = {
  kind: (typeof questionKinds)[number]
  text: string
  // "new:N" for the Nth item of `commitments`, or the id of a current item.
  target: string
  answers: WeekAnswer[]
}
export type WeekReply = {
  mode: 'replace' | 'update'
  // replace: the whole week. update: only the new items.
  commitments: WeekItem[]
  // update only: ids of current items that go away, and current items edited in full.
  remove: string[]
  change: CurrentWeekItem[]
  question: WeekQuestion | null
}
export type WeekRequest = { text: string; today: string; current: CurrentWeekItem[] }

// ---------- Prompt and schema

export const parseWeekSystemPrompt = `You read how someone describes their week in their own words (typed or dictated, typos and all) and turn it into the commitments that block their time. You get today's date, their current week (each item has an id) and what they said.

Choose the mode:
- replace: they describe a whole usual week. Put every commitment in commitments; leave remove and change empty.
- update: they only change some things ("midterm Thursday 2-4, no gym Wednesday"). Put only new items in commitments, the ids of items that go away in remove, and edited items in change (by id, with all their fields). Leave everything they didn't mention alone.

Each commitment:
- title: short, in their words, with obvious typos fixed ("bio lectre" is "Bio lecture"). If a block has no label, title it "Busy" with type other, and ask what it is.
- type: class (lectures, classes, labs), shift (work, office hours at a job, shifts), gym (gym, workouts, practice), study (study time, homework, group project meetings), other (anything else, such as events).
- days: 0 = Sunday through 6 = Saturday. One item can cover several days when the title and times are the same.
- start and end: 24-hour "HH:MM". Use only times they said. Read unlabeled AM/PM from context: early workouts are in the morning, and times within a day run forward ("9-10:30 lab then shift 4-8" is 09:00-10:30, then 16:00-20:00). Never make up a time. If a time is vague or missing ("gym in the mornings", "work Saturday afternoon"), leave start and end empty and ask about it.
- date: "" for anything that repeats every week. For a single occurrence (a midterm, an appointment, "this Thursday"), the YYYY-MM-DD of the next such day within 14 days of today, and days is just that weekday.
- skip: dates within 14 days of today when a repeating item doesn't happen ("no gym this Wednesday"). Usually empty.

Question: ask at most one, only when it's needed; otherwise null. Ask about what matters most:
- kind time: a vague or missing time. The answers set start and end, and the times must be written in the answer's label (label "7-8 AM", start "07:00", end "08:00").
- kind label: a block with no label. The answers set title and type.
- kind repeat: a change that could be just this week or every week ("no gym Wednesday"). Make no change for it outside the question; the answers make it: skip for just that date, days for the weekly days without it, or remove.
target is "new:N" for the Nth item (from 0) in commitments, or the id of a current item. Give exactly 3 short answers. In each answer, fields it doesn't set are "" or [] and remove is false.`

export function parseWeekUserPrompt({ text, today, current }: WeekRequest) {
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
  return `Today is ${weekday[weekdayOf(today)]}, ${today}.

Current week:
${current.length ? JSON.stringify(current) : '(empty)'}

What they said:
<week>
${text}
</week>`
}

const typeSchema = { type: 'string', enum: [...commitmentTypes] } as const
const itemProperties = {
  title: { type: 'string' },
  type: typeSchema,
  days: { type: 'array', items: { type: 'integer' }, description: '0 = Sunday … 6 = Saturday' },
  start: { type: 'string', description: '"HH:MM", 24-hour, or "" when not said' },
  end: { type: 'string', description: '"HH:MM", 24-hour, or "" when not said' },
  date: { type: 'string', description: '"YYYY-MM-DD" for a one-off, "" if it repeats' },
  skip: { type: 'array', items: { type: 'string' }, description: '"YYYY-MM-DD" dates' },
} as const
const itemSchema = {
  type: 'object',
  additionalProperties: false,
  required: Object.keys(itemProperties),
  properties: itemProperties,
} as const
const answerProperties = {
  label: { type: 'string' },
  title: { type: 'string' },
  type: { type: 'string', enum: ['', ...commitmentTypes] },
  start: { type: 'string' },
  end: { type: 'string' },
  days: { type: 'array', items: { type: 'integer' } },
  skip: { type: 'array', items: { type: 'string' } },
  remove: { type: 'boolean' },
} as const

export const weekReplySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['mode', 'commitments', 'remove', 'change', 'question'],
  properties: {
    mode: { type: 'string', enum: ['replace', 'update'] },
    commitments: { type: 'array', items: itemSchema },
    remove: { type: 'array', items: { type: 'string' } },
    change: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', ...Object.keys(itemProperties)],
        properties: { id: { type: 'string' }, ...itemProperties },
      },
    },
    question: {
      anyOf: [
        { type: 'null' },
        {
          type: 'object',
          additionalProperties: false,
          required: ['kind', 'text', 'target', 'answers'],
          properties: {
            kind: { type: 'string', enum: [...questionKinds] },
            text: { type: 'string' },
            target: { type: 'string' },
            answers: {
              type: 'array',
              description: 'Exactly 3.',
              items: {
                type: 'object',
                additionalProperties: false,
                required: Object.keys(answerProperties),
                properties: answerProperties,
              },
            },
          },
        },
      ],
    },
  },
}

// ---------- Checks

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/
const datePattern = /^\d{4}-\d{2}-\d{2}$/
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const isString = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length <= max
const isTitle = (value: unknown): value is string => isString(value, 60) && value.trim().length > 0
const isTime = (value: unknown): value is string =>
  typeof value === 'string' && timePattern.test(value)
const isDate = (value: unknown): value is string =>
  typeof value === 'string' && datePattern.test(value) && addDays(value, 0) === value
const isDays = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.length <= 7 &&
  value.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) &&
  new Set(value).size === value.length
const isType = (value: unknown): value is CommitmentType =>
  (commitmentTypes as readonly unknown[]).includes(value)

// Every clock time written in `text`, as the "HH:MM" values it could mean: "9:30" could be
// 09:30 or 21:30, "7pm" only 19:00. "BIO210" or "2026" aren't times.
export function writtenTimes(text: string) {
  const times = new Set<string>()
  const pattern = /(?<![\w:.])(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?![\w:]|\.\d)/gi
  const pad = (value: number) => String(value).padStart(2, '0')
  const withoutDates = text.replace(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/g, ' ')
  for (const [, hourText, minuteText = '00', meridiem] of withoutDates.matchAll(pattern)) {
    const hour = Number(hourText)
    const minute = Number(minuteText)
    if (hour > 23 || minute > 59) continue
    const hours = meridiem
      ? hour >= 1 && hour <= 12
        ? [(hour % 12) + (meridiem.toLowerCase().startsWith('p') ? 12 : 0)]
        : []
      : hour <= 12
        ? [hour % 12, (hour % 12) + 12]
        : [hour]
    for (const h of hours) times.add(`${pad(h)}:${pad(minute)}`)
  }
  if (/\bnoon\b/i.test(text)) times.add('12:00')
  if (/\bmidnight\b/i.test(text)) times.add('00:00')
  return times
}

// A commitment's fields. `allowEmptyTime` is for the one item a time question is about.
function checkItem(
  value: unknown,
  {
    today,
    backed,
    allowEmptyTime,
  }: { today: string; backed: Set<string>; allowEmptyTime: boolean },
): WeekItem | null {
  if (!isRecord(value)) return null
  const { title, type, days, start, end, date, skip } = value
  if (!isTitle(title) || !isType(type) || !isDays(days)) return null
  if (!isString(date, 10) || !Array.isArray(skip) || !skip.every(isDate)) return null
  const last = addDays(today, weekChangeDays - 1)
  const inRange = (day: string) => day >= today && day <= last
  if (start === '' && end === '') {
    if (!allowEmptyTime) return null
  } else {
    if (!isTime(start) || !isTime(end) || minutesOf(start) >= minutesOf(end)) return null
    if (!backed.has(start) || !backed.has(end)) return null
  }
  let itemDays = [...days].sort((a, b) => a - b)
  if (date) {
    // A one-off: its weekday is its only day, and it has nothing to skip.
    if (!isDate(date) || !inRange(date) || skip.length) return null
    itemDays = [weekdayOf(date)]
  } else if (!itemDays.length) return null
  if (!skip.every((day) => inRange(day) && itemDays.includes(weekdayOf(day)))) return null
  return {
    title: title.trim(),
    type,
    days: itemDays,
    start: start as string,
    end: end as string,
    date,
    skip: [...new Set(skip)].sort(),
  }
}

function checkAnswer(
  value: unknown,
  { kind, today, target }: { kind: WeekQuestion['kind']; today: string; target: WeekItem },
): WeekAnswer | null {
  if (!isRecord(value)) return null
  const { label, title, type, start, end, days, skip, remove } = value
  if (!isTitle(label) || !isString(title, 60) || !(type === '' || isType(type))) return null
  if (typeof start !== 'string' || typeof end !== 'string' || typeof remove !== 'boolean')
    return null
  if (!isDays(days) || !Array.isArray(skip) || !skip.every(isDate)) return null
  if (start || end) {
    // A suggested time is only a suggestion the person picks, so it must be in the label.
    const backed = writtenTimes(label)
    if (!isTime(start) || !isTime(end) || minutesOf(start) >= minutesOf(end)) return null
    if (!backed.has(start) || !backed.has(end)) return null
  }
  if (kind === 'time' && !(start && end)) return null
  if (kind === 'label' && !title.trim()) return null
  const last = addDays(today, weekChangeDays - 1)
  const targetDays = days.length ? days : target.days
  if (target.date && (skip.length || days.length)) return null
  if (!skip.every((day) => day >= today && day <= last && targetDays.includes(weekdayOf(day))))
    return null
  return {
    label: label.trim(),
    title: title.trim(),
    type,
    start,
    end,
    days: [...days].sort((a, b) => a - b),
    skip: [...new Set(skip)].sort(),
    remove,
  }
}

// The reply as the app can use it, or null if any part is malformed or guesses.
export function checkWeekReply(value: unknown, request: WeekRequest): WeekReply | null {
  if (!isRecord(value)) return null
  const { mode, commitments, remove, change, question } = value
  if (mode !== 'replace' && mode !== 'update') return null
  if (!Array.isArray(commitments) || !Array.isArray(remove) || !Array.isArray(change)) return null
  if (commitments.length > maxWeekItems || change.length > maxWeekItems) return null
  const { today, current } = request
  const ids = new Set(current.map(({ id }) => id))
  if (mode === 'replace' && (remove.length || change.length)) return null
  if (!remove.every((id) => typeof id === 'string' && ids.has(id))) return null
  if (new Set(remove).size !== remove.length) return null
  const changeIds = change.map((item) => (isRecord(item) ? item.id : undefined))
  if (!changeIds.every((id) => typeof id === 'string' && ids.has(id) && !remove.includes(id)))
    return null
  if (new Set(changeIds).size !== changeIds.length) return null

  // Times must come from what they said. An edited item may also keep its own times.
  const backed = writtenTimes(request.text)

  let parsedQuestion: WeekQuestion | null = null
  let timeTarget: string | null = null
  if (question !== null) {
    if (!isRecord(question)) return null
    const { kind, text, target, answers } = question
    if (!(questionKinds as readonly unknown[]).includes(kind)) return null
    if (!isTitle(text) || !isString(target, 100) || !Array.isArray(answers)) return null
    if (answers.length !== 3) return null
    const newIndex = /^new:(\d+)$/.exec(target)
    if (
      newIndex ? Number(newIndex[1]) >= commitments.length : mode === 'replace' || !ids.has(target)
    )
      return null
    if (kind === 'time') timeTarget = target
    parsedQuestion = { kind, text: text.trim(), target, answers } as WeekQuestion
  }

  const items: WeekItem[] = []
  for (const [index, item] of commitments.entries()) {
    const checked = checkItem(item, {
      today,
      backed,
      allowEmptyTime: timeTarget === `new:${index}`,
    })
    if (!checked) return null
    items.push(checked)
  }
  const changed: CurrentWeekItem[] = []
  for (const item of change as Record<string, unknown>[]) {
    const own = current.find(({ id }) => id === item.id)!
    const checked = checkItem(item, {
      today,
      backed: new Set([...backed, own.start, own.end]),
      allowEmptyTime: timeTarget === item.id,
    })
    if (!checked) return null
    changed.push({ id: item.id as string, ...checked })
  }

  if (parsedQuestion) {
    const { target, kind } = parsedQuestion
    const targetItem = target.startsWith('new:')
      ? items[Number(target.slice(4))]
      : (changed.find(({ id }) => id === target) ?? current.find(({ id }) => id === target))
    if (!targetItem || remove.includes(target)) return null
    // A time question is about an item with no time yet; nothing else may be left empty.
    if (kind === 'time' && (targetItem.start || targetItem.end)) return null
    const answers: WeekAnswer[] = []
    for (const answer of parsedQuestion.answers) {
      const checked = checkAnswer(answer, { kind, today, target: targetItem })
      if (!checked) return null
      answers.push(checked)
    }
    parsedQuestion = { ...parsedQuestion, answers }
  }
  if (!timeTarget && [...items, ...changed].some((item) => !item.start)) return null

  return {
    mode,
    commitments: items,
    remove: remove as string[],
    change: changed,
    question: parsedQuestion,
  }
}

// The request body, or null if it isn't one.
export function checkWeekRequest(value: unknown): WeekRequest | null {
  if (!isRecord(value)) return null
  const { text, today, current } = value
  if (typeof text !== 'string' || !text.trim() || text.length > maxWeekTextLength) return null
  if (!isDate(today) || !Array.isArray(current) || current.length > maxWeekItems) return null
  const items: CurrentWeekItem[] = []
  for (const item of current) {
    if (!isRecord(item) || !isString(item.id, 100) || !item.id) return null
    const { title, type, days, start, end, date, skip } = item
    if (!isTitle(title) || !isType(type) || !isDays(days) || !isTime(start) || !isTime(end))
      return null
    if (!isString(date, 10) || (date && !isDate(date))) return null
    if (!Array.isArray(skip) || skip.length > 30 || !skip.every(isDate)) return null
    items.push({ id: item.id, title, type, days, start, end, date, skip })
  }
  if (new Set(items.map(({ id }) => id)).size !== items.length) return null
  return { text: text.trim(), today, current: items }
}

// ---------- Applying a reply

// The week after a reply and (optionally) one of its answers. New items get ids
// `${idPrefix}-N`. `changed` lists the ids that are new or different, for highlighting.
export function applyWeekReply(
  current: CurrentWeekItem[],
  reply: WeekReply,
  answer: WeekAnswer | null,
  idPrefix: string,
) {
  const added = reply.commitments.map((item, index) => ({ ...item, id: `${idPrefix}-${index}` }))
  let week: CurrentWeekItem[]
  let changed = new Set<string>()
  if (reply.mode === 'replace') {
    week = added
  } else {
    week = current
      .filter(({ id }) => !reply.remove.includes(id))
      .map((item) => reply.change.find(({ id }) => id === item.id) ?? item)
      .concat(added)
    changed = new Set([...reply.change.map(({ id }) => id), ...added.map(({ id }) => id)])
  }
  const question = reply.question
  const targetId =
    question &&
    (question.target.startsWith('new:')
      ? `${idPrefix}-${question.target.slice(4)}`
      : question.target)
  // The row the question is about is highlighted too.
  if (targetId) changed.add(targetId)
  if (targetId && answer) {
    if (answer.remove) week = week.filter(({ id }) => id !== targetId)
    else
      week = week.map((item) =>
        item.id === targetId
          ? {
              ...item,
              title: answer.title || item.title,
              type: answer.type || item.type,
              start: answer.start || item.start,
              end: answer.end || item.end,
              days: answer.days.length ? answer.days : item.days,
              skip: [...new Set([...item.skip, ...answer.skip])].sort(),
            }
          : item,
      )
  }
  const removed =
    reply.mode === 'update' ? current.filter(({ id }) => !week.some((item) => item.id === id)) : []
  return { week, changed, removed }
}

// Whether "Looks right" needs an answer first: a time question (there's no time yet) or a
// this-week-or-every-week question (the change is in the answers). A label can stay "Busy".
export const needsAnswer = (reply: WeekReply) => !!reply.question && reply.question.kind !== 'label'
