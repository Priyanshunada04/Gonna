# Gonna

"Save the plan, not just the reel." A single-page Next.js app (App Router, React 19,
Tailwind CSS v4) deployed on Vercel. Originally exported from Figma Make; Payload CMS
and Supabase have been removed. There is no database: app state lives in the browser.

## Layout

- `src/app/(frontend)/GonnaApp.tsx` – the whole UI as one client component (all screens,
  demo data, navigation, screenshot upload + browser-side resize).
- `src/app/(frontend)/styles.css` – all styles (hand-written classes + `@import 'tailwindcss'`).
- `src/app/(frontend)/layout.tsx`, `page.tsx`, `not-found.tsx` – root layout and routes.
- `src/app/(frontend)/save/page.tsx` – `/save?u=<encoded reel link>`: opens the app on
  "When do you want to go?" for that link (falls back to the "Save a reel" link screen).
- `src/lib/reel-link.ts` – `parseReelLink` (http(s)-only link check shared by `/save?u=` and
  the in-app link field) and `describeReelLink`.
- `src/lib/free-time.ts` – the free-time engine (see Free time below).
- `src/lib/my-week.ts` – a real week: the raw text, its commitments (the demo's seed week),
  the one clarifying question expected from parse-week and a reply in parse-week's shape.
  Shared by the app and the tests; changing it changes the e2e expectations.
- `src/lib/outcomes.ts` – when to ask "Did you make it?" and "Still want this?", and Home's
  "This month" numbers (see Outcomes below). Pure; unit-tested.
- `src/lib/parse-week.ts` – parse-week's prompt, JSON schema and checks, and applying a reply
  to a week (see My week below). Pure; shared by the route, the app and the tests.
- `src/app/api/analyze-reel/route.ts` – `POST /api/analyze-reel`.
- `src/app/api/parse-week/route.ts` – `POST /api/parse-week`. These two routes are the only
  server code.
- `src/lib/make-site-settings.ts`, `src/lib/make-custom-code.tsx` – read
  `.figma/make/site.json` for title/meta/custom scripts (currently empty).
- `.figma/` – Figma Make tooling, kept for re-import. Vercel ignores it; don't delete it
  (the layout imports `.figma/make/site.json`).

## Save flow

Link first, details second. Both ways in (`/save?u=` and Home → "Save a reel", which asks
only for the link) share one flow: pick a time → the plan is saved right away as
"Saved reel" → an optional step offers a screenshot (analyze → confirm) or a short name.
The step right after saving confirms "Saved for [day, time]. I'll check in at [30 min
before]."; finishing it returns to Home. The lock-screen notification appears only when the
demo clock is set inside a plan's 30-minute check-in window; its copy uses only known parts.
Plans can have empty `type`/`area`/`detail`/`image`; every screen must render without them.
A screenshot's ~400px JPEG thumbnail (≤ 60 KB data URL) is stored as the plan's `image`.

## Free time

`src/lib/free-time.ts` is a pure engine (no React or DOM; unit-tested in `free-time.test.ts`).
From My week's commitments, the other planned plans and the demo clock it finds free windows
of 90+ minutes between 8 AM and 10 PM over the next 14 days. Plans block 90 minutes (trips 4
hours); resolved and Someday plans block nothing. Calendar maths uses UTC dates and minutes
past midnight, so it's timezone- and DST-proof. Times always show AM/PM ("free until 10 PM").

- "When do you want to go?" shows the 3 best windows (one per day, soonest, starting at
  least 60 minutes from now) plus "This weekend" and "Someday". The window's end is saved as
  the plan's `freeUntil`.
- Someday means no time: `when: null`, no check-in, no notification, listed under Someday
  on Home.
- After details are added, if the chosen time clashes with the opening hours or the type's
  usual times (bakery/café mornings, restaurant lunch or dinner, museum/outdoors daytime,
  event evenings), a screen offers "[Name] closes at [time]. Move to [best window]?" with
  Move / Keep my time. No prompt when the time fits.
- "Next week" moves a plan to the first fitting window at least 7 days after the later of its
  time and now (same time a week on if nothing fits), and Home says where it moved.
- Commitments repeat on their `days` every week, except on their `skip` dates; one with a
  `date` is a one-off on that date only (`appliesOn`).

## My week

The demo clock starts on Sun, Nov 15, 7 AM (a bakery's top pick is "Today 8 AM · free until
1 PM").

- "Tell me your week, the way you'd say it to a friend": voice first. A large centered mic
  under the heading, labeled "Tap to talk" → "Listening… tap to stop" → "Reading your
  week…", with a live transcript box and a Stop button while listening; after stopping, what
  was heard is in an editable text box. Until the mic is really capturing, the status says
  "Getting the mic ready…". Browsers end recognition sessions on their own (pauses, ~1 min,
  network blips); `useSpeechInput` starts a new one until Stop is tapped (giving up after 3
  sessions in a row that hear nothing), keeps words still in progress when a session ends,
  and writes a result reported final twice only once. "or type it instead" reveals the text box. Without
  speech recognition, or when the mic is refused, the text box shows directly with "Voice
  isn't available here. Type your week instead." The hint is "e.g. Gym Mon–Thu…" when the
  week is empty, otherwise "Tell me what changed, e.g. Midterm Thursday 2–4". "Read my week"
  stays disabled (saying why) until there's text, then posts `{ text, today, current }`
  to `/api/parse-week`; `today` is the demo clock's date and `current` is My week with ids.
- The route calls Claude like analyze-reel does (`claude-opus-5-5`, `output_config.format`
  JSON schema, effort medium, server-side refusal fallback) and returns a checked reply:
  `mode` replace (a whole week in `commitments`) or update (new items in `commitments`, ids in
  `remove`, edited items in `change`), plus at most one `question` (kind time, label or
  repeat) with exactly 3 answers, each carrying the change it makes.
- Never guess times: `checkWeekReply` rejects any time that isn't written in the text (an
  edited item may keep its own times; an answer's times must be in its label). A vague time
  comes back empty with a time question. One-off and skipped dates must be within 14 days.
  The browser runs the same check on the reply. Errors stay generic: `Invalid week.` (400)
  or `The week could not be read.` (502/503).
- The result shows on the week grid (drawn from the data, Monday first, 6 AM–10 PM) with the
  question card; changed rows are highlighted. "Looks right" applies it; a time or
  this-week-or-every-week question needs an answer first, an unlabeled block can stay "Busy".
  Remove (with Undo) and "Add a study block today" still work.
- After any week change, `findNewClashes` lists upcoming plans that now run into a commitment
  they didn't before. My week asks about each: "[Plan] clashes with [commitment]. Move to
  [best window]?" with Move / Keep my time. Plans only move on Move; a kept clash isn't asked
  again.

## UI conventions

- One primary (`.primary-btn`), one secondary (`.outline-btn`, `.on-dark` on dark cards) and
  one text-link style (`.text-link`). Same words for the same action (Move / Keep my time).
- Every screen but the lock screen has a "My week" button (calendar icon + text); My week's
  back button returns to the screen it was opened from.
- Confirmations and Undo use one toast (`ToastRegion`): one at a time, announced via
  aria-live, 3 s (5 s with Undo, paused on hover or focus). Remove, "Not anymore" and "Let
  it go" offer Undo, which restores the item as it was.
- "Not now" on the notification and "Did you make it?", "Decide later" on "Still want this?":
  back to Home, nothing recorded.
- Spacing scale 4/8/12/16/24/32/48 and type scale 12/14/16/20/24/30/36 (`--s-*`, `--t-*` in
  styles.css). Tap targets ≥ 44px, ≥ 8px apart. Helper text uses `--grey-3` (≥ 4.5:1);
  never rely on placeholders for hints. Visible `:focus-visible` everywhere; animations off
  under `prefers-reduced-motion`. Safe areas via `env(safe-area-inset-*)`; the frame fits
  short phones (no min-height).

## Outcomes

Every number and prompt comes from real plans; nothing is seeded. An outcome (`went`,
`not-this-time`, `released`) is stored with `resolvedAt`, the demo-clock time it was recorded.

- "Did you make it?" appears when the demo clock is set to 8 PM or later on a plan's day
  (and past the plan's own time) while it has no outcome. Yes records `went`, Not this time
  `not-this-time`; then it asks about the day's next plan, if any, or returns Home.
- "Still want this?" replaces the moment card once a plan has been pushed 3 times. Keep
  (equal weight with Let it go) quiets it until the next push (`keptAtPush`); Let it go
  records `released`, which takes it off Home and counts it as resolved.
- Home: "This month: X resolved · Y went" counts outcomes recorded in the demo clock's
  month. "Letting go is fine. N plans cleared this month." counts `released` (Let it go and
  Not anymore), and leaves out the count when it's 0.
- Pictures are only the plan's own screenshot thumbnail, a seed plan's photo, or the link
  icon. There is no stock photo; stored plans with any other image show the link icon.

## Reel analysis

The browser downscales the screenshot (≤1600px long edge, JPEG 0.85) and posts it as
multipart `image` to `/api/analyze-reel`. The route validates type (JPG/PNG/WebP) and
size (1 byte–8 MB), calls Claude via `@anthropic-ai/sdk` (`claude-opus-5-5`, image input,
`output_config.format` JSON schema, server-side refusal fallback), validates the result
(including the 0–1 confidence range, which the schema can't express), and returns
`{ name, type, area, hours, cost, dates }`, each `{ value, source, confidence }`.
`type.value` is a category, never copied text: one of bakery, café, restaurant, event,
museum, outdoors, trip, activity, other, or empty (enforced by the schema enum and the
checks); `type.source` quotes the visible evidence.
Errors are deliberately generic: `Invalid screenshot.` (400) or
`The screenshot could not be read.` (502/503).

Keep the prompts, schemas, checks and error messages (both routes) stable unless asked to
change them.

## Secrets

- `ANTHROPIC_API_KEY` is read only in the two `route.ts` files via `process.env`. Never
  import it into client code, never add it to `next.config.ts` `env`, never prefix it
  `NEXT_PUBLIC_`.
- Local: put it in `.env.local` (git-ignored). Vercel: Project → Settings → Environment
  Variables.

## Commands

Use pnpm (`npx pnpm@10` if it isn't installed).

- `pnpm install`
- `pnpm dev` – http://localhost:3000
- `pnpm build` – type-checks and builds; run before committing.
- `pnpm test` – unit tests (`node --test`, Node runs the TypeScript directly).
- `node scripts/parse-week-live.mjs` – by hand, with `pnpm dev` running and the key set: sends
  the real week to `/api/parse-week` (a real, billed Claude call) and checks the reply against
  `my-week.ts`. Not part of `pnpm test`.
- `pnpm test:e2e` – with `pnpm dev` running, clicks through both ways into saving a reel and
  My week (`scripts/e2e/clickthrough.mjs`) in the installed Google Chrome via
  `playwright-core`. `/api/analyze-reel` and `/api/parse-week` are mocked. Screenshots go to
  `test-results/e2e/` (git-ignored). Env: `E2E_BASE_URL`, `CHROME_PATH`, `E2E_SCREENSHOTS`.

## Rules

- Don't change screens, styles or copy unless asked.
- `next/image` runs with `images.unoptimized: true`; images are remote Unsplash URLs or
  `data:` previews. No custom loader.
- Vercel caps request bodies at 4.5 MB; keep the browser-side resize in place.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
