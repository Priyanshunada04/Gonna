# Gonna

"Save the plan, not just the reel." A single-page Next.js app (App Router, React 19,
Tailwind CSS v4) deployed on Vercel. Originally exported from Figma Make; Payload CMS
and Supabase have been removed. There is no database: app state lives in the browser.
The background, research and HCAI frameworks are in `docs/PROJECT_BRIEF.md`.

## Principles

These eight design principles are the spine of the product and its case study. Every change
keeps them.

1. **The human decides; the AI remembers and follows through.** The AI never schedules
   anyone's life on its own: nothing is added, moved or removed without a tap.
2. **One question at save time.** Saving stays almost as fast as tapping save on Instagram.
3. **Show what the AI read, and let me fix it.** Show source quotes, mark "Not found" instead
   of guessing, and let every field be edited.
4. **My fixed week comes first.** Only suggest real free time.
5. **Show up at the moment of choice.** Sunday morning, not Monday night.
6. **No guilt pile.** After 3 pushes, ask "Still want this?" Letting go counts as resolved.
7. **The reel stays the source.** Always link back to the original.
8. **AI rules inside the app:** never guess a time; ask at most one question.

Working rules:

- Never put an API key in code, logs or prompts.
- Keep all tests green, and add tests for every new behavior.
- Ask before adding a database, an auth provider or any paid service.
- If a change bends a principle, stop and say why before going on.

## Layout

- `src/app/(frontend)/GonnaApp.tsx` – the client entry and frame; `useAppState` holds the
  view and every handler, `AppViews.tsx` renders one screen at a time.
- `src/components/screens/` – one file per screen (Home, Save, QuickSave, Details,
  Screenshot, Confirm, Reschedule, Lock, Moment, CheckIn, StillWant, MyWeek, FirstRun,
  PlanMissing, InstallShortcut, Settings, Privacy).
- `src/components/ui/` – shared pieces (Icon, Header, PrimaryButton, PlanRow, WeekGrid,
  DueBanner, CalendarButton, CalendarUpdateCard, ConfirmSheet, OnboardingBar, HomeScreenTip…).
- `src/hooks/` – `useMode` (real or demo), `useClock` (the one "now"), `useSettings`,
  `useStoredState`, `usePlans`, `useCommitments` (My week and its clash queue), `useSaveFlow`
  (link → time → details → reschedule), `useCalendar`, `useDemoControls`, `useEntryRoute`
  (`/save?u=`, `/plan/<id>`), `useHomeScreenTip`, `useToast`, `useSpeechInput`.
- `src/lib/plans.ts` – the Plan and Commitment types, seed plans and week, formatting
  helpers, `findDuePlan`, `nextWeekWhen`; `plan-name.ts` (`planLabel`), `reel-extraction.ts`,
  `screenshot.ts` (browser-side resize and thumbnail), `week.ts`.
- `src/app/(frontend)/styles.css` – the CSS entry: `src/styles/fonts.css` (Archivo and Inter
  from `public/fonts/`, OFL), `@import 'tailwindcss'`,
  then `src/styles/tokens.css` and the parts in `src/styles/` in cascade order (base, voice,
  home, save, confirm, moment, my-week, demo-clock, settings, layout, controls, a11y). Keep that
  order; add new rules to the part they belong to.
- `src/styles/tokens.css` – every color, type size, spacing step, radius, shadow and motion
  duration, named by role (`--color-accent`, `--color-text-muted`, `--radius-card`,
  `--shadow-toast`, `--duration-toast`). Use tokens, never raw values, in the parts.
- Keep files in `src/app`, `src/components`, `src/hooks` and `src/styles` under about 400
  lines.

- `src/app/(frontend)/layout.tsx`, `page.tsx`, `not-found.tsx` – root layout and routes.
- `src/app/(frontend)/save/page.tsx` – `/save?u=<encoded reel link>`: opens the app on
  "When do you want to go?" for that link (falls back to the "Save a reel" link screen).
- `src/app/(frontend)/plan/[id]/page.tsx` – `/plan/<id>`, the link inside a calendar event
  (see Calendar reminders below).
- `src/lib/reel-link.ts` – `parseReelLink` (http(s)-only, shared by `/save?u=` and the link
  field), `describeReelLink`, `linkKind`.
- `src/lib/ics.ts` (the .ics file), `src/lib/calendar.ts` (moves and the "new time" offer),
  `src/lib/shortcut.ts` (the iOS Shortcut's iCloud link). Pure; unit-tested.
- `src/lib/free-time.ts` – the free-time engine (see Free time below).
- `src/lib/my-week.ts` – a made-up student's week (not a real person's): the raw text, its
  commitments (the demo's seed week), the one clarifying question expected from parse-week
  and a reply in parse-week's shape. Shared by the app and the tests; changing it changes the
  e2e expectations. Keep Sunday 8 AM–1 PM free (the croissant demo) and the seed plans (Thu
  6 PM, Sat 2:30 PM) in free time.
- `src/lib/outcomes.ts` – when to ask "Did you make it?" and "Still want this?", and Home's
  "This month" numbers (see Outcomes below). Pure; unit-tested.
- `src/lib/parse-week.ts` – parse-week's prompt, JSON schema and checks, and applying a reply
  to a week (see My week below). Pure; shared by the route, the app and the tests.
- `src/app/api/analyze-reel/route.ts` – `POST /api/analyze-reel`.
- `src/app/api/parse-week/route.ts` – `POST /api/parse-week`. These two routes are the only
  server code.
- `src/lib/api-guard.ts` – `guardRequest`, run first in both routes (see API protection
  below).
- `src/lib/make-site-settings.ts`, `src/lib/make-custom-code.tsx` – read
  `.figma/make/site.json` for title/meta/custom scripts (currently empty).
- `.figma/` – Figma Make tooling, kept for re-import. Vercel ignores it; don't delete it
  (the layout imports `.figma/make/site.json`).

## Real mode and demo mode

Real mode is the default; demo mode is for walkthroughs and the e2e suite. `ModeProvider`
(`src/hooks/useMode.tsx`) reads the mode once on the client before anything renders (an
empty frame until then), and the app is mounted per mode (`key={mode}`), so the two never
share state. Storage keys and the migration live in `src/lib/storage.ts`.

- **Real:** `useClock()` is the device's local time ("YYYY-MM-DDTHH:MM"), re-read every 30 s
  and on `visibilitychange`/`focus`. It starts empty (`gonna.real.plans`,
  `gonna.real.commitments`). The first plain open starts the first run, three steps under a
  minute, each with "Step n of 3" and a skip (`OnboardingBar`): 1, what Gonna and its AI do
  ("Set up my week", "Try the demo", "Skip setup"); 2, My week; 3, one save (Save a reel).
  Leaving step 1 sets `gonna.firstRunDone`; a shared `/save?u=` link skips it. Home's
  greeting has no name. No demo clock and no lock screen.
  - Banner (`findBannerPlan`, `src/lib/check-ins.ts`): from the check-in time (Settings; 30
    minutes before unless changed, none when off) until 30 minutes after a plan starts, while unanswered, Home shows its moment card at the top.
    "Not now" stores `bannerDismissedFor` (the plan's time; a moved plan shows it again).
  - "Did you make it?" (`findCatchUpCheckIn`): checked on every tick and open, from Home.
    Due at the evening check-in time (Settings; 8 PM unless changed) on the plan's day (or
    its own time if later); a missed evening is asked at
    the next open, oldest first, one at a time, once per plan (`checkInAskedAt`), and only
    for plans from the last 7 days. Older unanswered plans stay on Home without a question.
- **Demo:** "Try the demo" or `?demo=1` (stored as `gonna.mode`; the parameter is dropped
  from the address). Today's behavior: seed plans, the sample week, the demo clock
  (`gonna.demo.now`, starting Sun, Nov 15, 7 AM), and `setDemoNow`, which opens the lock
  screen or "Did you make it?". Data under `gonna.demo.*`. A "Demo · Exit" pill sits across
  from the demo clock; Exit returns to real mode. Home's greeting says "Priyanshu".
- Data under the old keys (`gonna.plans`, `gonna.commitments`, `gonna.now`) is moved to the
  demo keys once (`migrateLegacyKeys`) and the old keys removed.
- New ids come from `newId` (time plus a random part), never `Date.now()` alone.

## Settings

Home's gear (a 44px icon button named "Settings", next to "My week"; Home only) opens
`SettingsScreen`. Choices live in `src/lib/settings.ts` (`cleanSettings` repairs anything
stored that isn't on offer) and are kept per mode (`gonna.<mode>.settings`, `useSettings`).

- **Check in before a plan:** 15, 30 (default) or 60 minutes, or Off. Drives Home's banner,
  the demo's notification window (`findDuePlan`), "I'll check in at …" on the Saved step and
  the alarm in calendar files added from then on (Off: no banner, no notification, no line,
  no VALARM).
- **Evening check-in:** 6–11 PM, default 8 PM: when "Did you make it?" comes (both modes).
- **AI reading of screenshots:** On (default) or Off. Off: the Saved step offers "Type the
  details" instead of "Add a screenshot", which opens the same details form empty
  (`typeDetails`); nothing is sent to `/api/analyze-reel`.
- Real mode: "Try the demo", and "Delete all my data", which asks first in an in-app sheet
  (`ConfirmSheet`; "Keep my data" has focus, Escape cancels) and then removes
  `gonna.real.*` and `gonna.firstRunDone` (`deleteRealData`) and starts again at the first
  run. The demo's data is never touched.
- Demo mode: "Reset demo data" (moved from the demo clock's sheet).
- The app remounts after a mode switch or a delete (`useMode`'s `epoch`); a `/save?u=` or
  `/plan/<id>` entry isn't replayed once the address is back at `/`.
- `GonnaApp.tsx` renders the frame; the state and handlers are in `src/hooks/useAppState.ts`
  and the screen switch in `src/app/(frontend)/AppViews.tsx`.

## Calendar reminders

A web app can't wake a closed phone, so real reminders come from the phone's own calendar.
Real mode only; the demo has no calendar (its dates are past and its data stays separate).

- **Add to calendar** (`useCalendar`, `CalendarButton`, a 44px text link): on the Saved step
  and on the moment card of a planned plan with a time. One tap downloads one .ics
  (`buildIcs`): named by `calendarTitle` (= `planLabel`, see Save flow), start and end in UTC
  from the device's time zone (90 minutes, trips 4 hours), the area as the location if
  known, the reel link and `<this address>/plan/<id>` in the notes, and an alarm at the
  check-in time from Settings (none when off). Nothing reaches the calendar without the tap.
  The tap records `calendarAddedFor` and `calendarAddedSequence`.
- **Moves and renames:** every change of a plan's time or name (title, type, area) goes
  through `updatePlan`, which raises `calendarSequence` (`applyPlanChanges`); the UID
  (`<id>@gonna`) never changes. Once an added plan changes (`calendarChange`), Home shows
  "[Plan] moved to [time]" / "[Plan] has a new name" with "Add the new time" / "Update the
  calendar event" and "Not now" (`findCalendarUpdate`), and the moment card offers the same.
  Both say "If your calendar still shows the old time (name), delete that one." macOS and
  iPhone Calendar (tested on production in Safari: after "Next week" + "Add the new time" it
  updated the same event) replace it in place, so no `/api/ics`; the line is for other apps.
- **`/plan/<id>`** opens real mode (leaving the demo), skips the first run, waits until the
  plans are read, then shows the plan's moment card, or "This plan isn't on this phone."
  (`PlanMissingScreen`) with "Go to Home". Plans stay on the device and browser they were
  saved on, which is why the link uses the address the plan was saved on.
- **iOS Shortcut:** `docs/ios-shortcut.md`. `InstallShortcutScreen` exists, but the first-run
  screen and Home only link to it once `shortcutInstallUrl` is a real iCloud link
  (`shortcutAvailable`). Never show a placeholder or "coming soon" a user can reach.
- No service worker, web push or analytics.

## Save flow

Link first, details second. Both ways in (`/save?u=` and Home → "Save a reel", which asks
only for the link) share one flow: pick a time → the plan is saved right away, unnamed →
the Saved step asks "What is it?" (one field, nothing filled in, skippable), or offers a
screenshot (analyze → confirm; Confirm asks "What is it?" on the name row when the read
found no name) or, with AI reading off or a link that isn't a reel, "Type the details".
"What is it?" fits principle 2: the one question at save time is still "When?"; the plan
already exists, and the name is asked only when nothing gave one and can be skipped.
- **Names** (`plan-name.ts`): an unnamed plan (`title` '' or the old "Saved reel") is shown
  as `planLabel`: type · area if read, else "Instagram reel" / "TikTok reel" / "Link from
  <host>" (`linkKind` in `reel-link.ts`: Instagram /reel/, /reels/, /p/, /tv/, /share/;
  TikTok /@user/video/, vm./vt.tiktok.com, /t/). Any other link is called a link
  ("This isn't a reel, so Gonna can't read it. Name it yourself."), with no screenshot step.

The step right after saving confirms "Saved for [day, time]. I'll check in at [30 min
before]."; finishing it returns to Home. In the demo, the lock-screen notification appears
only when the demo clock is set inside a plan's 30-minute check-in window; its copy uses only
known parts. Real mode shows Home's banner instead (see above).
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

In the demo, the clock starts on Sun, Nov 15, 7 AM (a bakery's top pick is "Today 8 AM · free until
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
  isn't available here. Type your week instead." The hint is "e.g. Gym Mon, Wed, Fri 7–8 AM…" when the
  week is empty, otherwise "Tell me what changed, e.g. Midterm Thursday 2–4". "Read my week"
  stays disabled (saying why) until there's text, then posts `{ text, today, current }`
  to `/api/parse-week`; `today` is the clock's date (`useClock`) and `current` is My week with ids.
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
- Spacing scale 4/8/12/16/24/32/48 and type scale 12/14/16/20/24/30/36 (`--space-*`,
  `--font-size-*` in `src/styles/tokens.css`). Tap targets ≥ 44px (`--tap-target`), ≥ 8px
  apart. Helper text uses `--color-text-muted` (≥ 4.5:1);
  never rely on placeholders for hints. Visible `:focus-visible` everywhere; animations off
  under `prefers-reduced-motion`. Safe areas via `env(safe-area-inset-*)`; the frame fits
  short phones (no min-height).

## Outcomes

Every number and prompt comes from real plans; nothing is seeded. An outcome (`went`,
`not-this-time`, `released`) is stored with `resolvedAt`, the clock's time when it was recorded.

- "Did you make it?" appears when the demo clock is set to 8 PM or later on a plan's day
  (and past the plan's own time) while it has no outcome; in real mode, as described under
  Real mode. Yes records `went`, Not this time `not-this-time`; then the demo asks about the
  day's next plan, if any, and real mode returns Home, where the next one is asked.
- "Still want this?" replaces the moment card once a plan has been pushed 3 times. Keep
  (equal weight with Let it go) quiets it until the next push (`keptAtPush`); Let it go
  records `released`, which takes it off Home and counts it as resolved.
- Home: "This month: X resolved · Y went" counts outcomes recorded in the clock's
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

## API protection

Both routes call `guardRequest` (`src/lib/api-guard.ts`) before anything else, without a
paid service:

- **Origin:** only `https://gonnaai.vercel.app`, this deployment's own Vercel addresses
  (`VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_PROJECT_PRODUCTION_URL`) and, when not running
  on Vercel, `http://localhost` / `127.0.0.1`. Anything else, or no Origin, gets 403
  `Not allowed.` Browsers always send Origin on these POSTs; scripts must send it themselves
  (`parse-week-live.mjs` does).
- **Per-IP limit:** 60 requests an hour (campus and university networks share IPs), then
  429 with `Retry-After` and a message saying when to try again. It's in memory, so it's
  best-effort on serverless (per instance, reset when an instance is recycled). The
  Anthropic spending limit is the real cap.
- **max_tokens** is about twice the largest measured `usage.output_tokens` (which includes
  reasoning). Each route logs `output_tokens` and `stop_reason` (sizes only, never content);
  check Vercel's logs before changing the prompt or the cap. parse-week: 4096 (largest
  measured 1,089 for a 330-character week, Dec 1, 2026, after the prompt change; raised
  for long weeks of up to 2,000 characters). analyze-reel: still 16000, not measured yet.
- **Safe logs:** a failure is logged by `failureReason()` (`src/lib/log-safe.ts`): only its
  fixed message or the error's name, since a JSON parse error quotes the model's text.
- **IP purge:** `api-guard.ts` drops an IP's count as soon as its hour is over.

## Privacy

`PrivacyScreen` (Settings → Privacy, and "What's sent and kept" on the screenshot step) is
the privacy note. Every sentence must stay true: point to the code or a linked page
(MDN SpeechRecognition, Vercel's Privacy Notice, WebKit's 7-day cap post, Anthropic's
Commercial Terms and DPA). Change the code and the note together.
- Nothing is loaded from another site: fonts and seed photos are in `public/`, old stored
  Unsplash seed URLs are rewritten (`seed-images.ts`). `scripts/e2e/privacy.mjs` fails on
  any request that isn't to the app.
- **Home Screen tip** (`HomeScreenTip`, `home-screen.ts`): iPhone Safari only, not already
  on the Home Screen, real mode, after the first plan; once ("Got it" or "Why?", which opens
  the note at "What stays on this phone"). Stored in `gonna.real.homeScreenTip`.

## Commands

Use pnpm (`npx pnpm@10` if it isn't installed).

- `pnpm install`
- `pnpm dev` – http://localhost:3000
- `pnpm build` – type-checks and builds; run before committing.
- `pnpm test` – unit tests (`node --test`, Node runs the TypeScript directly).
- `node scripts/parse-week-live.mjs` – by hand, with `pnpm dev` running and the key set: sends
  the sample week to `/api/parse-week` (a real, billed Claude call) and checks the reply
  against `my-week.ts`. Not part of `pnpm test`.
- `pnpm test:e2e` – with `pnpm dev` running, seven suites in the installed Google Chrome via
  `playwright-core`: `scripts/e2e/clickthrough.mjs` walks the demo (demo mode, both ways into
  saving a reel, My week, outcomes; its sections are in `scripts/e2e/demo/`, helpers in
  `demo/lib.mjs` and `demo/week-lib.mjs`); `scripts/e2e/real-time.mjs` checks real mode with
  Playwright's clock (first run, demo on and off, old keys, the banner, "Did you make it?"
  catch-up, no past suggestions); `scripts/e2e/calendar.mjs` checks "Add to calendar" (the
  downloaded .ics), moves, `/plan/<id>`, `/save?u=` links and the hidden Shortcut screen;
  `scripts/e2e/settings.mjs` checks Settings (timing, evening, AI off, delete, the demo's);
  `scripts/e2e/privacy.mjs` checks the note, the Home Screen tip and that no request leaves
  the app; `scripts/e2e/onboarding.mjs` the first run's steps; `names.mjs` names and link kinds. Both APIs are mocked;
  `scripts/e2e/offline.mjs` is a backstop for any outside request, so a flaky network can't
  stall a page load. Screenshots go to `test-results/e2e/` (git-ignored). Env:
  `E2E_BASE_URL`, `CHROME_PATH`, `E2E_SCREENSHOTS`.
- `pnpm test:visual` – with `pnpm dev` running, captures every view at 390×844: the demo's
  seeded and empty states and eight real-mode views at fixed times
  (`scripts/visual/snapshots.mjs`: mocked APIs, the app's own photos and fonts, fixed Chrome
  text flags (`local-fonts.mjs`), any request not to the app or a local fixture
  logged as `OUTSIDE` and failing the run, reduced motion, waits for fonts
  and decoded images; the pixel compare is `compare.mjs`) and compares them pixel by pixel with
  the latest approved set, `docs/visual/phase-3/` (what changed and why:
  `docs/visual/phase-3/CHANGES.md`). A refactor must keep all 43 identical. When a change is
  meant to look different, capture a new set with `--out <dir>`. `docs/visual/baseline/` is
  the case study's "before" set; never overwrite it without asking.

## Rules

- Don't change screens, styles or copy unless asked.
- `next/image` runs with `images.unoptimized: true`; images are the app's own files in
  `public/demo/` or `data:` previews. No custom loader.
- Vercel caps request bodies at 4.5 MB; keep the browser-side resize in place.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
