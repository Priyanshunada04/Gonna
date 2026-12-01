// A made-up student's week (classes, a campus library job, gym, study blocks), typed the
// way a person would. It's the demo's seed week (GonnaApp) and the fixture for the
// free-time engine tests and for POST /api/parse-week. It is not anyone's real schedule.
//
// Days follow Date#getUTCDay: 0 = Sunday … 6 = Saturday. Times are 24-hour "HH:MM".

export type CommitmentType = 'class' | 'shift' | 'gym' | 'study' | 'other'
export type ParsedCommitment = {
  title: string
  type: CommitmentType
  days: number[]
  start: string
  end: string
}

// The input, exactly as written (typos and all).
export const myWeekText = `mon gym 7-8, bio lecture 10:00-11:30, library shift 2-6
tue 9:00-10:30 stats lab, 12:30-2:00 calc, study grp 6-8pm
wed gym 7-8, bio lecture 10-11:30, 1:00-3:00, library shift 4-8
thurs 9-10:30 stats lab, 12:30-2 calc
fri gym 7-8 then library shift 10-2
sat sleep in lol, study 11-2
sun 1pm-4pm study at the libary`

// What the text means. Unlabeled AM/PM is read from context: gym is early morning, and
// times run forward through the day ("10:00-11:30, library shift 2-6" is 2–6 PM).
export const myWeekCommitments: ParsedCommitment[] = [
  { title: 'Gym', type: 'gym', days: [1, 3, 5], start: '07:00', end: '08:00' },
  { title: 'Bio lecture', type: 'class', days: [1, 3], start: '10:00', end: '11:30' },
  { title: 'Library shift', type: 'shift', days: [1], start: '14:00', end: '18:00' },
  { title: 'Stats lab', type: 'class', days: [2, 4], start: '09:00', end: '10:30' },
  { title: 'Calc', type: 'class', days: [2, 4], start: '12:30', end: '14:00' },
  { title: 'Study group', type: 'study', days: [2], start: '18:00', end: '20:00' },
  // Wednesday 1–3 has no label; the time is clear, so it's kept and asked about.
  { title: 'Busy', type: 'other', days: [3], start: '13:00', end: '15:00' },
  { title: 'Library shift', type: 'shift', days: [3], start: '16:00', end: '20:00' },
  { title: 'Library shift', type: 'shift', days: [5], start: '10:00', end: '14:00' },
  { title: 'Study', type: 'study', days: [6], start: '11:00', end: '14:00' },
  { title: 'Study', type: 'study', days: [0], start: '13:00', end: '16:00' },
]

// parse-week should ask exactly one question, and it should be about this block (what it
// is), not about any time. Wording and suggested answers are up to the model.
export const myWeekQuestionAbout = { days: [3], start: '13:00', end: '15:00' }

// A reply in the shape POST /api/parse-week returns for myWeekText with an empty current week:
// the whole week, and the one question (about the unlabeled Wednesday block). Used by the
// unit tests and as the e2e mock; the real model's wording will differ.
export const myWeekReply = {
  mode: 'replace' as const,
  commitments: myWeekCommitments.map((item) => ({ ...item, date: '', skip: [] as string[] })),
  remove: [] as string[],
  change: [],
  question: {
    kind: 'label' as const,
    text: 'What’s on Wednesday from 1 PM to 3 PM?',
    target: 'new:6',
    answers: [
      { label: 'Class', title: 'Class', type: 'class' as const },
      { label: 'Library shift', title: 'Library shift', type: 'shift' as const },
      { label: 'Study time', title: 'Study time', type: 'study' as const },
    ].map((answer) => ({ ...answer, start: '', end: '', days: [], skip: [], remove: false })),
  },
}
