// Unit tests for parse-week's checks and for applying a reply. Run with `pnpm test`.
// The real model is exercised by hand with scripts/parse-week-live.mjs.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { myWeekCommitments, myWeekQuestionAbout, myWeekReply, myWeekText } from './my-week.ts'
import {
  applyWeekReply,
  checkWeekReply,
  checkWeekRequest,
  needsAnswer,
  writtenTimes,
  type CurrentWeekItem,
  type WeekAnswer,
  type WeekReply,
} from './parse-week.ts'

const today = '2026-11-15' // Sunday
const clone = <T>(value: T): T => structuredClone(value)
const noAnswer: Omit<WeekAnswer, 'label'> = {
  title: '',
  type: '',
  start: '',
  end: '',
  days: [],
  skip: [],
  remove: false,
}
const answer = (label: string, set: Partial<WeekAnswer> = {}): WeekAnswer => ({
  label,
  ...noAnswer,
  ...set,
})

// The seed week with ids, as the app sends it.
const current: CurrentWeekItem[] = myWeekCommitments.map((item, index) => ({
  ...item,
  id: `week-${index}`,
  date: '',
  skip: [],
}))
const gymId = 'week-0'

describe('writtenTimes', () => {
  test('reads each time with both meanings unless AM/PM is given', () => {
    const times = writtenTimes('office from 9:00-1:00 then 4:00-6:45 BIO210 lecture')
    for (const time of ['09:00', '21:00', '01:00', '13:00', '04:00', '16:00', '06:45', '18:45'])
      assert.ok(times.has(time), time)
    for (const time of ['02:00', '10:00', '14:00', '22:00'])
      assert.ok(!times.has(time), `BIO210 is not a time (${time})`)
    assert.deepEqual([...writtenTimes('1:00pm-4:00pm')], ['13:00', '16:00'])
    assert.deepEqual([...writtenTimes('7am')], ['07:00'])
    assert.deepEqual([...writtenTimes('Midterm Thursday 2–4')].sort(), [
      '02:00',
      '04:00',
      '14:00',
      '16:00',
    ])
    assert.ok(writtenTimes('lunch at noon').has('12:00'))
    assert.equal(writtenTimes('on 2026-11-19').size, 0)
  })
})

describe('checkWeekReply: the sample week', () => {
  const request = { text: myWeekText, today, current: [] }

  test('the expected reply passes, unchanged', () => {
    const checked = checkWeekReply(clone(myWeekReply), request)
    assert.ok(checked)
    assert.deepEqual(
      checked.commitments.map(({ date, skip, ...item }) => item),
      myWeekCommitments,
    )
  })

  test('exactly one question, about the unlabeled Wednesday block, not a time', () => {
    const checked = checkWeekReply(clone(myWeekReply), request)!
    assert.equal(checked.question?.kind, 'label')
    const target = checked.commitments[Number(checked.question!.target.slice(4))]
    assert.deepEqual(
      { days: target.days, start: target.start, end: target.end },
      myWeekQuestionAbout,
    )
    assert.equal(needsAnswer(checked), false) // "Busy" is fine until it's answered
  })

  test('gym as PM is a guess the text does not support', () => {
    // "7-8" allows 19:00, so this passes the time check: AM/PM from context is the
    // model's job, and the live script checks it.
    const evening = clone(myWeekReply)
    evening.commitments[0] = { ...evening.commitments[0], start: '19:00', end: '20:00' }
    assert.ok(checkWeekReply(evening, request))
    // A time that isn't in the text at all is rejected.
    const made_up = clone(myWeekReply)
    made_up.commitments[0] = { ...made_up.commitments[0], start: '06:30', end: '07:30' }
    assert.equal(checkWeekReply(made_up, request), null)
  })

  test('applying it, with and without the answer', () => {
    const checked = checkWeekReply(clone(myWeekReply), request)!
    const plain = applyWeekReply([], checked, null, 'n')
    assert.equal(plain.week.length, 11)
    assert.equal(plain.week[6].title, 'Busy')
    assert.deepEqual([...plain.changed], ['n-6'])
    const answered = applyWeekReply([], checked, checked.question!.answers[1], 'n')
    assert.deepEqual(
      { title: answered.week[6].title, type: answered.week[6].type },
      { title: 'Library shift', type: 'shift' },
    )
  })
})

describe('checkWeekReply: rules', () => {
  const update = (reply: Partial<WeekReply>): WeekReply => ({
    mode: 'update',
    commitments: [],
    remove: [],
    change: [],
    question: null,
    ...reply,
  })
  const midterm = {
    title: 'Midterm',
    type: 'class' as const,
    days: [4],
    start: '14:00',
    end: '16:00',
    date: '2026-11-19',
    skip: [],
  }
  const text = 'Midterm Thursday 2–4, no gym Wednesday'
  const request = { text, today, current }
  const noGymWednesday = {
    kind: 'repeat' as const,
    text: 'No gym just this Wednesday, or every Wednesday?',
    target: gymId,
    answers: [
      answer('Just this Wednesday', { skip: ['2026-11-18'] }),
      answer('Every Wednesday', { days: [1, 5] }),
      answer('Keep gym'),
    ],
  }

  test('an update: a one-off plus a this-week-or-every-week question', () => {
    const checked = checkWeekReply(
      update({ commitments: [midterm], question: noGymWednesday }),
      request,
    )
    assert.ok(checked)
    assert.equal(needsAnswer(checked), true)
    const thisWeek = applyWeekReply(current, checked, checked.question!.answers[0], 'n')
    assert.equal(thisWeek.week.length, 12)
    assert.deepEqual(thisWeek.week.find(({ id }) => id === gymId)?.skip, ['2026-11-18'])
    assert.deepEqual([...thisWeek.changed].sort(), ['n-0', gymId])
    const everyWeek = applyWeekReply(current, checked, checked.question!.answers[1], 'n')
    assert.deepEqual(everyWeek.week.find(({ id }) => id === gymId)?.days, [1, 5])
    const keep = applyWeekReply(current, checked, checked.question!.answers[2], 'n')
    assert.deepEqual(
      keep.week.find(({ id }) => id === gymId),
      current[0],
    )
  })

  test('a one-off takes its weekday from its date', () => {
    const checked = checkWeekReply(update({ commitments: [{ ...midterm, days: [2] }] }), request)
    assert.deepEqual(checked?.commitments[0].days, [4])
  })

  test('one-off and skipped dates must be in the next 14 days', () => {
    const late = { ...midterm, date: '2026-11-29' }
    assert.equal(checkWeekReply(update({ commitments: [late] }), request), null)
    const lastDay = { ...midterm, date: '2026-11-28' } // a Saturday, the 14th day
    assert.ok(checkWeekReply(update({ commitments: [lastDay] }), request))
    const past = { ...midterm, date: '2026-11-12' }
    assert.equal(checkWeekReply(update({ commitments: [past] }), request), null)
  })

  test('a skipped date must be one of the item’s days', () => {
    const wrongDay = {
      ...noGymWednesday,
      // Gym is Mon, Wed, Fri; Thursday isn't one of its days.
      answers: [answer('Thursday', { skip: ['2026-11-19'] }), ...noGymWednesday.answers.slice(1)],
    }
    assert.equal(checkWeekReply(update({ question: wrongDay }), request), null)
  })

  test('ids must be in the current week; replace can’t remove or change', () => {
    assert.equal(checkWeekReply(update({ remove: ['nope'] }), request), null)
    assert.ok(checkWeekReply(update({ remove: [gymId] }), request))
    const edited = { ...current[1], title: 'Biology lecture' }
    assert.ok(checkWeekReply(update({ change: [edited] }), request))
    assert.equal(checkWeekReply(update({ change: [{ ...edited, id: 'nope' }] }), request), null)
    assert.equal(checkWeekReply({ ...update({ remove: [gymId] }), mode: 'replace' }, request), null)
  })

  test('a changed item may keep times from the current week', () => {
    // "rename bio lecture to biology": no times in the text, but they're already in the week.
    const renamed = { ...current[1], title: 'Biology' }
    assert.ok(
      checkWeekReply(update({ change: [renamed] }), { ...request, text: 'rename bio lecture to biology' }),
    )
  })

  test('never guess a time: a vague one comes back empty with a time question', () => {
    const vagueText = 'work Saturday afternoon'
    const work = {
      title: 'Work',
      type: 'shift' as const,
      days: [6],
      start: '',
      end: '',
      date: '',
      skip: [],
    }
    const ask = {
      kind: 'time' as const,
      text: 'What time is work on Saturday?',
      target: 'new:0',
      answers: [
        answer('1–5 PM', { start: '13:00', end: '17:00' }),
        answer('2–6 PM', { start: '14:00', end: '18:00' }),
        answer('3–7 PM', { start: '15:00', end: '19:00' }),
      ],
    }
    const vague = { ...request, text: vagueText }
    const checked = checkWeekReply(update({ commitments: [work], question: ask }), vague)
    assert.ok(checked)
    assert.equal(needsAnswer(checked), true)
    const applied = applyWeekReply(current, checked, checked.question!.answers[1], 'n')
    assert.deepEqual(applied.week.at(-1), { ...work, id: 'n-0', start: '14:00', end: '18:00' })
    // A guessed time instead of a question.
    const guessed = { ...work, start: '13:00', end: '17:00' }
    assert.equal(checkWeekReply(update({ commitments: [guessed] }), vague), null)
    // An empty time with no question about it.
    assert.equal(checkWeekReply(update({ commitments: [work] }), vague), null)
    // A time question's answers must say the time they set.
    const unlabeled = {
      ...ask,
      answers: [answer('Afternoon', { start: '13:00', end: '17:00' }), ...ask.answers.slice(1)],
    }
    assert.equal(checkWeekReply(update({ commitments: [work], question: unlabeled }), vague), null)
    // ...and every answer must set one.
    const noTime = { ...ask, answers: [answer('Not sure'), ...ask.answers.slice(1)] }
    assert.equal(checkWeekReply(update({ commitments: [work], question: noTime }), vague), null)
    // A time question about an item that already has a time.
    const timed = { ...work, start: '13:00', end: '17:00' }
    assert.equal(
      checkWeekReply(update({ commitments: [timed], question: ask }), {
        ...vague,
        text: 'work Saturday 1-5',
      }),
      null,
    )
  })

  test('times: HH:MM, start before end', () => {
    const backwards = { ...midterm, start: '16:00', end: '14:00' }
    assert.equal(checkWeekReply(update({ commitments: [backwards] }), request), null)
    const sloppy = { ...midterm, start: '2:00', end: '4:00' }
    assert.equal(checkWeekReply(update({ commitments: [sloppy] }), request), null)
  })

  test('days 0–6, no repeats, at least one', () => {
    const weekly = { ...midterm, date: '' }
    assert.ok(checkWeekReply(update({ commitments: [weekly] }), request))
    for (const days of [[7], [4, 4], [], [1.5]])
      assert.equal(
        checkWeekReply(update({ commitments: [{ ...weekly, days }] }), request),
        null,
        String(days),
      )
  })

  test('exactly three answers, and a target that exists', () => {
    const two = { ...noGymWednesday, answers: noGymWednesday.answers.slice(0, 2) }
    assert.equal(checkWeekReply(update({ question: two }), request), null)
    assert.equal(
      checkWeekReply(update({ question: { ...noGymWednesday, target: 'new:0' } }), request),
      null,
    )
    assert.equal(
      checkWeekReply(update({ question: { ...noGymWednesday, target: 'nope' } }), request),
      null,
    )
  })

  test('types and malformed values', () => {
    assert.equal(
      checkWeekReply(update({ commitments: [{ ...midterm, type: 'exam' as 'class' }] }), request),
      null,
    )
    assert.equal(
      checkWeekReply(update({ commitments: [{ ...midterm, title: '  ' }] }), request),
      null,
    )
    assert.equal(checkWeekReply(null, request), null)
    assert.equal(checkWeekReply({ ...update({}), mode: 'merge' }, request), null)
  })
})

describe('checkWeekRequest', () => {
  test('accepts the app’s request and trims the text', () => {
    const checked = checkWeekRequest({ text: `  ${myWeekText}  `, today, current })
    assert.equal(checked?.text, myWeekText)
    assert.equal(checked?.current.length, 11)
  })

  test('rejects empty or long text, bad dates and bad items', () => {
    assert.equal(checkWeekRequest({ text: ' ', today, current }), null)
    assert.equal(checkWeekRequest({ text: 'x'.repeat(2001), today, current }), null)
    assert.equal(checkWeekRequest({ text: 'gym', today: '2026-02-30', current }), null)
    assert.equal(
      checkWeekRequest({ text: 'gym', today, current: [{ ...current[0], start: '6:30' }] }),
      null,
    )
    assert.equal(checkWeekRequest({ text: 'gym', today, current: [current[0], current[0]] }), null)
    assert.equal(checkWeekRequest('gym'), null)
  })
})
