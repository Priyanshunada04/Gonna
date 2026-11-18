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
- `src/lib/my-week.ts` – a real week: the raw text, its commitments (the demo's seed week)
  and the one clarifying question expected from parse-week. Shared by the app and the tests;
  changing it changes the e2e expectations.
- `src/app/api/analyze-reel/route.ts` – `POST /api/analyze-reel`, the only server code.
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

Keep the prompt, schema, checks and error messages stable unless asked to change them.

## Secrets

- `ANTHROPIC_API_KEY` is read only in `route.ts` via `process.env`. Never import it into
  client code, never add it to `next.config.ts` `env`, never prefix it `NEXT_PUBLIC_`.
- Local: put it in `.env.local` (git-ignored). Vercel: Project → Settings → Environment
  Variables.

## Commands

Use pnpm (`npx pnpm@10` if it isn't installed).

- `pnpm install`
- `pnpm dev` – http://localhost:3000
- `pnpm build` – type-checks and builds; run before committing.
- `pnpm test` – unit tests (`node --test`, Node runs the TypeScript directly).
- `pnpm test:e2e` – with `pnpm dev` running, clicks through both ways into saving a reel
  (`scripts/e2e/clickthrough.mjs`) in the installed Google Chrome via `playwright-core`.
  `/api/analyze-reel` is mocked. Screenshots go to `test-results/e2e/` (git-ignored).
  Env: `E2E_BASE_URL`, `CHROME_PATH`, `E2E_SCREENSHOTS`.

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
