// By hand only: sends the sample week (src/lib/my-week.ts) to POST /api/parse-week, which calls
// Claude with ANTHROPIC_API_KEY (a real, billed request), and checks the reply against the
// fixture: the same commitments (days, times, types) and one question about the unlabeled
// Wednesday 1–3 PM block. Kept out of `pnpm test`.
//
//   pnpm dev                              # in another terminal, with .env.local
//   node scripts/parse-week-live.mjs
//
// Env: E2E_BASE_URL (default http://localhost:3000).
import { myWeekCommitments, myWeekQuestionAbout, myWeekText } from '../src/lib/my-week.ts'

const base = (process.env.E2E_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')
let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  (${detail})` : ''}`)
  if (!ok) failures++
}

const started = Date.now()
const response = await fetch(`${base}/api/parse-week`, {
  method: 'POST',
  // The API only answers Gonna's own pages (src/lib/api-guard.ts).
  headers: { 'content-type': 'application/json', origin: new URL(base).origin },
  body: JSON.stringify({ text: myWeekText, today: '2026-11-15', current: [] }),
})
const reply = await response.json()
console.log(`${response.status} in ${((Date.now() - started) / 1000).toFixed(1)} s`)
console.log(JSON.stringify(reply, null, 2))
check('200 with a checked reply', response.ok, reply.error)
if (!response.ok) process.exit(1)

// Compare per day, since one item may cover several days or be split in two.
const slots = (items) =>
  items
    .flatMap(({ days, start, end, type }) => days.map((day) => `${day} ${start}–${end} ${type}`))
    .sort()
const expected = slots(myWeekCommitments)
const actual = slots(reply.commitments)
check('mode replace', reply.mode === 'replace', reply.mode)
check(
  'same days, times and types as the fixture',
  JSON.stringify(actual) === JSON.stringify(expected),
  `missing: ${expected.filter((slot) => !actual.includes(slot)).join(', ') || 'none'}; extra: ${
    actual.filter((slot) => !expected.includes(slot)).join(', ') || 'none'
  }`,
)
check(
  'gym is in the morning',
  reply.commitments.some((item) => item.type === 'gym' && item.start === '07:00'),
)
check(
  'no one-offs or skips',
  reply.commitments.every((item) => !item.date && !item.skip.length),
)

const question = reply.question
check('exactly one question', !!question)
if (question) {
  const target = reply.commitments[Number(question.target.replace('new:', ''))]
  check('about a missing label, not a time', question.kind === 'label', question.kind)
  check(
    'about the Wednesday 1–3 PM block',
    !!target &&
      JSON.stringify(target.days) === JSON.stringify(myWeekQuestionAbout.days) &&
      target.start === myWeekQuestionAbout.start &&
      target.end === myWeekQuestionAbout.end,
    target && `${target.title} ${target.days} ${target.start}–${target.end}`,
  )
  console.log(
    `      “${question.text}” → ${question.answers.map(({ label }) => label).join(' / ')}`,
  )
}
console.log(`\n${failures ? `${failures} FAILED` : 'All checks passed'}`)
process.exit(failures ? 1 : 0)
