// A real student week, as typed by its owner. It's the demo's seed week (GonnaApp) and the
// fixture for the free-time engine tests and for POST /api/parse-week.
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
export const myWeekText = `monday 6:30-7:30 gym time, office from 9:00-1:00 then 4:00-6:45 CSC648 lecture
tuesday 6:30-7:30 gym time, 9:30- 12:30 lecure, 5:00-7:00 group project meeting
wednesday 6:30-7:30 gym time, 9:00-1:00, 3:00-7:00pm attend tech events
thursday 6:30-7:30 gym time, 9:30-12:30 lecture, 1:00-5:00 office
friday 9:00-1:00 office then free
saturday - 9:00-2:00 study time then free
sunday - 1:00pm-4:00pm study time`

// What the text means. Unlabeled AM/PM is read from context: gym is early morning, and
// times run forward through the day ("9:00-1:00 then 4:00-6:45" is 9 AM–1 PM, 4–6:45 PM).
export const myWeekCommitments: ParsedCommitment[] = [
  { title: 'Gym', type: 'gym', days: [1, 2, 3, 4], start: '06:30', end: '07:30' },
  { title: 'Office', type: 'shift', days: [1, 5], start: '09:00', end: '13:00' },
  { title: 'CSC648 lecture', type: 'class', days: [1], start: '16:00', end: '18:45' },
  { title: 'Lecture', type: 'class', days: [2, 4], start: '09:30', end: '12:30' },
  { title: 'Group project meeting', type: 'study', days: [2], start: '17:00', end: '19:00' },
  // Wednesday 9–1 has no label; the time is clear, so it's kept and asked about.
  { title: 'Busy', type: 'other', days: [3], start: '09:00', end: '13:00' },
  { title: 'Tech events', type: 'other', days: [3], start: '15:00', end: '19:00' },
  { title: 'Office', type: 'shift', days: [4], start: '13:00', end: '17:00' },
  { title: 'Study time', type: 'study', days: [6], start: '09:00', end: '14:00' },
  { title: 'Study time', type: 'study', days: [0], start: '13:00', end: '16:00' },
]

// parse-week should ask exactly one question, and it should be about this block (what it
// is), not about any time. Wording and suggested answers are up to the model.
export const myWeekQuestionAbout = { days: [3], start: '09:00', end: '13:00' }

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
    text: 'What’s on Wednesday from 9 AM to 1 PM?',
    target: 'new:5',
    answers: [
      { label: 'Office', title: 'Office', type: 'shift' as const },
      { label: 'Class', title: 'Class', type: 'class' as const },
      { label: 'Study time', title: 'Study time', type: 'study' as const },
    ].map((answer) => ({ ...answer, start: '', end: '', days: [], skip: [], remove: false })),
  },
}
