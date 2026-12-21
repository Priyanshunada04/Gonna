# Gonna

**Save the plan, not just the reel.**

[Live app](https://gonnaai.vercel.app) · [3-minute video](https://youtu.be/zUDJIspZyOI) · Case study (coming soon)

<!-- Add docs/images/hero.png: Home, the "When?" step and a moment card side by side. -->
![Gonna: Home, the "When?" step and a moment card](docs/images/hero.png)

## The problem

When I save an Instagram reel, I often make a decision at the same moment: "I'll go to this bakery on Sunday." Instagram keeps the reel and throws the decision away.

One Monday I saved a croissant bakery reel and decided to go that Sunday. By Sunday I'd forgotten. Days later the algorithm showed me a similar reel, and only then did I remember. The algorithm was my only reminder, and it came at random and too late.

<!-- Fill in from the survey once all responses are in. Use counts, not percentages. -->
In a survey of [N] students, [X] said they usually or sometimes have a time in mind when they save something, and [Y] said forgetting is what gets in the way.

At least 7 apps already organize saved reels. They all help you find a save later. None of them capture when you meant to use it, or check that against your real week.

## How it works

1. **Share a reel to Gonna**, through an iOS Shortcut or by pasting the link.
2. **Answer one question: "When?"** Gonna suggests times that fit your real week.
3. **Optionally add a screenshot.** The AI reads the name, area, hours, cost and dates, shows the exact words it used, and marks anything it can't see as "Not found".
4. **Gonna brings the plan back** 30 minutes before, and asks at 8 PM whether you went. If you push a plan 3 times, it asks "Still want this?"

## Design principles, and where the code enforces them

| Principle | How the code enforces it |
| --- | --- |
| The human decides; the AI remembers and follows through | When your week changes, plans that now clash ask "Move" or "Keep my time". Nothing moves without a tap (`findNewClashes` in `src/lib/free-time.ts`). |
| One question at save time | `/save?u=<link>` opens straight on "When?". Details are optional and come after the plan is saved (`src/app/(frontend)/save/page.tsx`). |
| Show what the AI read, and let me fix it | Every field comes back with its source quote copied word for word, or empty with confidence 0. The server rejects any reply that doesn't match the schema (`src/app/api/analyze-reel/route.ts`). Every field can be edited. |
| My fixed week comes first | Suggestions only use free windows of 90 minutes or more between 8 AM and 10 PM over the next 14 days, at least an hour from now (`findFreeWindows`, `suggestTimes`). |
| Show up at the moment of choice | A check-in 30 minutes before a plan, and "Did you make it?" at 8 PM (`src/lib/outcomes.ts`). |
| No guilt pile | After 3 pushes, "Still want this?" gives Keep and Let it go equal weight, and letting go counts as resolved (`asksStillWant`, `monthStats`). |
| The reel stays the source | Every plan links back to the original reel. |
| Never guess a time; ask at most one question | `checkWeekReply` rejects any time that isn't written in your own words, and allows one clarifying question with three answers (`src/lib/parse-week.ts`). |

**The number that matters:** the share of plans that get resolved (went or let go), not only "went". My own baseline is about 1 in 4 saves ever used.

## Stack

- Next.js 16 (App Router, Turbopack), React 19, TypeScript, Tailwind CSS 4, deployed on Vercel
- Anthropic API, called only from two server routes; the key never reaches the browser
- Data stays in the browser (localStorage): no accounts and no database

## Run it locally

Requires Node 24 and pnpm 9 to 11 (`npx pnpm@10` works without a global install).

1. `npx pnpm@10 install`
2. Create `.env.local` with one line, `ANTHROPIC_API_KEY=...` (it's git-ignored; never commit it)
3. `npx pnpm@10 dev`, then open http://localhost:3000

## Tests

- `npx pnpm@10 test`: 166 unit tests for the free-time engine, week parsing, outcomes, real-time check-ins, storage, settings, the API guard, calendar files, shared links, plan names and failure states
- `npx pnpm@10 test:e2e`: 540 end-to-end checks with Playwright: 226 walking the demo, 58 for real time, 67 for calendar reminders and plan links, 46 for Settings, 25 for privacy (no request leaves the app), 37 for onboarding, 36 for plan names and link kinds, and 45 for failure states (start the dev server first)
- `npx pnpm@10 test:visual`: 62 screenshots of every view, compared pixel by pixel with the latest approved set (`docs/visual/`)
- `scripts/parse-week-live.mjs` calls the real API and costs money, so it isn't part of the test run
- Live-run results (date, checks passed, output tokens) go in the commit message of the change they test, and the largest output size goes in `AGENTS.md` under API protection

<!-- Counts as of Dec 21, 2026 (Phase 4). Update them after each phase. -->

## How AI helped build it, and where I overruled it

- I designed the first screens in Figma Make. Its first version moved a plan to next week on its own, which breaks the first principle, so I changed it to ask first.
- After watching a screen recording of myself sharing a reel, I flipped the flow from screenshot first to decision first.
- When Figma Make's sandbox blocked the AI call, I moved the code to Claude Code and Vercel.
- I had the AI write the unit and end-to-end tests, then break the code on purpose to prove the tests catch it.

## Status and limits

- Gonna runs on your phone's real time. "Try the demo" (or `?demo=1`) switches to a demo with a sample week and a demo clock that starts on a Sunday at 7 AM, so the whole loop can be shown in a few minutes.
- Reminders appear inside the app when it's open: a banner on Home around a plan's time, and "Did you make it?" from 8 PM (or at the next open). To be reminded with the app closed, "Add to calendar" puts a plan in the phone's own calendar with an alarm 30 minutes before; the event links back to the plan. After a plan moves, Gonna offers the new time; a calendar that understands updates (like macOS Calendar) replaces the old event, and Gonna says to delete the old one if it's still there.
- Instagram has no public API for saved posts, so Gonna works from the shared link plus an optional screenshot.
- Plans live on one device until accounts and sync exist.
- The AI's confidence score is its own estimate, not a calibrated probability.

## About

Started in November 2026 as a product design challenge. Designed and built by [Priyanshu Nada](https://nadadesign.netlify.app), product designer and Computer Science senior at San Francisco State University.
