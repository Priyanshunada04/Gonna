# Gonna: project brief

The context behind Gonna: the problem, the design principles, the human-centered AI (HCAI)
guidelines it follows, and what's been learned so far. `AGENTS.md` holds the working rules
for the code; this file holds the why.

## Who and why

I'm Priyanshu Nada, a product designer in San Francisco (SFSU). I built Gonna for a product
design challenge (Nov 2026) and submitted it on Nov 21, 2026.

Now I want to turn Gonna into a portfolio-quality, fully working product: a better UI, real
features in place of the demo shortcuts, and clear human-centered AI guidelines built into
the design and documented. The end result should be:

1. A working app people can use day to day, not only a demo.
2. A portfolio case study that shows my process, my decisions and the HCAI principles behind
   them.

## The project in one paragraph

Gonna: save the plan, not just the reel. When I save an Instagram reel, my mind also makes a
decision ("I'll go to this bakery Sunday"). Instagram saves the reel and throws the decision
away. Gonna captures that decision at save time with one question, "When?", suggests times
from my real week, and brings the plan back at the moment I'm deciding what to do. Then it
asks whether I went.

**The croissant story** (the whole project in five steps): on a Monday I saved a croissant
bakery reel in SF and decided "I'll go Sunday." Instagram saved the reel, not the decision.
By Sunday I'd forgotten. Days later the algorithm showed me a similar reel, and only then did
I remember. The algorithm was my only reminder, and it came at random and too late.

**Numbers:** I save about 25 to 30 reels a week and go back to maybe 5 to 10. I ran a Google
Form survey of classmates. The results are [fill in: X of Y had a time in mind when they
saved; Z forgot anyway].

**Market check (Nov 16, 2026):** at least 7 apps organize saved reels: ClipVault, Vestron,
Ordo, Memry, Trott, InstaSave, ReelSafe. They all help you find a save. None capture when you
meant to use it or check it against your real week. That gap is Gonna.

## Links

| What | Link |
| --- | --- |
| Live app | https://gonnaai.vercel.app (Vercel project "gonnaai") |
| Video (unlisted, under 3 minutes) | https://youtu.be/zUDJIspZyOI |
| Code | https://github.com/Priyanshunada04/Gonna |

## How it's built today

- **Stack:** Next.js 16.4.5 (Turbopack, App Router), TypeScript, deployed on Vercel. Node 24;
  pnpm 9 to 11 (`npx pnpm@10 …` works without a global install).
- **AI:** the Anthropic API, called only from two server routes. The key lives in
  `.env.local` (git-ignored) and in Vercel's Environment Variables as `ANTHROPIC_API_KEY`. It
  must never reach browser code.
  - `/api/analyze-reel` reads a reel screenshot and returns strict JSON (name, type from a
    fixed category list, area, hours, cost, dates), each with a source quote, or "Not
    found". It never guesses.
  - `/api/parse-week` turns a spoken or typed week into commitments. It asks at most one
    clarifying question with 3 answers, and the server rejects any time that isn't in the
    text.
- **Data:** localStorage only. There are no accounts, no sync and no backend database.
  Thumbnails are stored as 400px JPEGs under about 60 KB.
- **Key files:** `src/app/(frontend)/GonnaApp.tsx` (the main app, very large), `styles.css`,
  `src/app/(frontend)/save/page.tsx`, `src/lib/reel-link.ts` (`parseReelLink`),
  `src/lib/free-time.ts` (`findFreeWindows`, `suggestTimes`, `parseOpenHours`,
  `findNewClashes`), `src/lib/my-week.ts` (a made-up student's week, used as the demo seed
  and test fixture), `AGENTS.md`, `scripts/e2e/clickthrough.mjs`,
  `scripts/parse-week-live.mjs`.
- **Tests (all passing Nov 21, 2026):** 79 unit tests (`npx pnpm@10 test`) and 215
  end-to-end checks (`npx pnpm@10 test:e2e`; start the app first with `npx pnpm@10 dev`).
  `scripts/parse-week-live.mjs` calls the real API, costs money and is not part of
  `pnpm test`.
- **Save flow: decision first.** Link → "When?" → saved → optional details (screenshot or
  "Name it").
- **From Instagram:** Share → an iOS Shortcut that opens
  `https://gonnaai.vercel.app/save?u=<URL-encoded link>`. The Shortcut is: Receive URLs from
  Share Sheet → URL Encode Shortcut Input → Text `https://gonnaai.vercel.app/save?u=` + URL
  Encoded Text → Open URLs. It's not yet confirmed that the Shortcut passes the link on its
  own. Measured Share → Saved: about 13 seconds.
- **Free-time engine:** windows of 90+ minutes between 8 AM and 10 PM over 14 days. A plan
  blocks 90 minutes; a trip blocks 4 hours. Suggestions are at least 60 minutes from now, one
  per day, and fit the type (bakeries and cafés get mornings). "Someday" has no time. "Next
  week" moves to the first fitting window at least 7 days later, never into the past.
  Supports one-off events and skipped dates.
- **Follow-through:** a check-in 30 minutes before a plan; "Did you make it?" at 8 PM on the
  plan's day; "Still want this?" after 3 pushes, where Keep and Let it go have equal weight.
  Stats come only from real outcomes ("This month: N resolved · N went"). Removing or letting
  go shows an Undo toast.
- **My week:** the mic is the main action (Web Speech API), with a typed fallback. A week
  grid shows what the AI heard, plus one question. When the week changes, Gonna finds clashes
  and asks Move / Keep my time. It never moves a plan without asking.
- **Demo-only shortcuts to replace:** a demo clock that starts Sun 7:00 AM, in-app
  "notifications" driven by that clock, localStorage, and a hard-coded week fixture.
- **Design today:** white, black and orange `#FF5A1F`; Archivo (headings) and Inter (body);
  the 60-30-10 color rule; Nielsen's heuristics; WCAG 2.2 AA (4.5:1 contrast, 44px tap
  targets, visible focus, reduced motion respected).

## Design principles

Keep these; they're the spine of the case study.

1. **The human decides; the AI remembers and follows through.** The AI never schedules my
   life on its own.
2. **One question at save time.** Saving must stay almost as fast as tapping save on
   Instagram.
3. **Show what the AI read, and let me fix it.** Show source quotes, mark "Not found" instead
   of guessing, and let me edit every field.
4. **My fixed week comes first.** Only suggest real free time.
5. **Show up at the moment of choice.** Sunday morning, not Monday night.
6. **No guilt pile.** After 3 pushes, ask "Still want this?" Letting go counts as resolved.
7. **The reel stays the source.** Always link back to the original.
8. **AI rules inside the app:** never guess a time; ask at most one question.

**The number that matters:** the share of plans resolved (went or let go), not only "went".
My baseline is about 1 in 4 saves used.

## HCAI guidelines to adopt and document

Map every AI touchpoint (reading the reel, parsing my week, suggesting times, finding clashes,
timing check-ins) to these frameworks in a table that goes in the case study:

- **Microsoft's Guidelines for Human-AI Interaction** (Amershi et al., CHI 2019; 18
  guidelines), especially: make clear what the system can do and how well; show contextually
  relevant information; support efficient correction and dismissal; scope services when in
  doubt; make clear why the system did what it did; learn from user behavior; convey the
  consequences of user actions; give global controls.
- **Google PAIR's People + AI Guidebook:** mental models, explainability and trust, feedback
  and control, errors and graceful failure.
- **Shneiderman's HCAI framework:** high automation and high human control, not one at the
  cost of the other.
- **Apple Human Interface Guidelines, Machine Learning:** calibrated confidence, attribution,
  corrections.

**Gaps to close:**

- Explain why a time was suggested ("You're free until 1 PM; bakeries are best in the
  morning").
- Show the AI's confidence and give one-tap correction everywhere.
- Add a settings page with global controls: notification timing, AI on or off, delete all
  data.
- Write a plain-language privacy note: what's sent to the AI, what's stored, for how long.
- Handle failures gracefully: offline, AI down, an unreadable reel.
- Learn from outcomes, for example plans that keep getting pushed at a certain time, without
  taking control away from me.

## What "fully working" should mean (proposal; challenge it)

> Status, Nov 30, 2026: the build plan keeps data on each device for now. Accounts, sync, web
> push and a public launch are deferred; real reminders come from "Add to calendar" (.ics).

1. **Accounts and sync:** sign-in and a real database, so plans survive across devices and
   browsers.
2. **Real reminders:** an installable PWA with web push, and/or "Add to calendar" (.ics).
   Remove the demo clock from the real experience, but keep a hidden demo mode for portfolio
   walkthroughs.
3. **Capture from Instagram:** on iOS, a reliable Shortcut with an install link and clear
   setup; on Android, the PWA Web Share Target API. Instagram has no public API for saved
   posts, so the shared link (plus an optional screenshot) is the input.
4. **My week:** keep voice and text; optionally add read-only Google Calendar sync later.
5. **Onboarding:** under 60 seconds: what Gonna does, set up my week, install the Shortcut,
   try one save.
6. **Better UI:** refresh the design system (tokens, components) in Figma, then match the
   code to it. Split `GonnaApp.tsx` into components.
7. **Quality:** keep all tests green, add tests for every new feature, run an accessibility
   audit (WCAG 2.2 AA), handle errors and empty states, and set a spending cap on the API.
8. **Portfolio case study:** problem → research → principles → iterations (including where I
   overruled the AI) → HCAI mapping → final product → what I'd measure. Artifacts already in
   hand: the croissant story, the survey, the market check, Figma Make before and after, the
   "Origin is disallowed" → Claude Code pivot, the decision-first flip from watching my own
   screen recording, and the test results.

## History worth knowing (don't repeat these mistakes)

- Figma Make's sandbox blocked the AI call (upstream 520, "Origin is disallowed"). A Supabase
  Edge Function returned 404 because it was never deployed. So everything moved to Claude
  Code + Vercel. Delete the old Supabase function and its secret if they still exist.
- Payload CMS got added to the build by accident and was removed. Don't add a CMS.
- Next.js 16.4.2 had security warnings, so it was upgraded to 16.4.5. Keep dependencies
  patched.
- I overruled Figma Make when its first version moved a plan to next week on its own. Now
  the app asks first.
- I flipped the flow from screenshot first to decision first after watching my own screen
  recording of sharing a reel.
- Earlier bugs fixed: a stock photo showing for screenshot plans (now only real thumbnails),
  the type coming back as "Pastry box" (now limited to categories), a notification showing
  right after saving (now a confirmation), and "Next week" moving a plan into the past.

## Ground rules

- **Security:** never paste an API key into chat, Figma Make or a Claude Code prompt. Keys
  live only in `.env.local` and Vercel's Environment Variables. Keep a spending cap on the
  Anthropic account. Rotate any key that was ever exposed.
- **Honesty:** claims in the case study must match what the app actually does. Only use
  numbers that were measured.
- **Design:** don't break the principles above. If a feature needs to bend one, say so and
  explain the trade-off.
