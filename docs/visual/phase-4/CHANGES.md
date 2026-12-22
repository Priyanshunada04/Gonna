# Phase 4 snapshots: what changed from Phase 3

`docs/visual/phase-3/`, `docs/visual/phase-2/` and `docs/visual/baseline/` stay as they are.
This folder is the set after Phase 4 (onboarding, Settings, the privacy note, failure states,
names and link kinds, My week fixes). `pnpm test:visual` now compares against this folder.

Captured with `scripts/visual/snapshots.mjs` at 390×844: the same 43 views as Phase 3, plus
19 new ones. The view definitions moved out of `snapshots.mjs`. The old views are in
`views.mjs` and the new ones in `views-phase4.mjs`. Every old view keeps its number and name.

## Why the 43 old views are compared with `main`, not with `phase-3/`

Chrome updated (now 159.0.8154.110) after `phase-3/` was captured on Dec 11. Text renders a
little differently now. `main`, captured again today on this Chrome, differs from
`phase-3/` in 42 of 43 views without any code change. So each old view below was compared
with `main` (0cf639e + 516e76f), captured today on the same Chrome. `phase-3/` was not
re-captured.

## The 43 old views: 22 identical, 21 changed on purpose

Identical to `main`: seeded 01–05, 09, 11, 12, 15–17, 19–21; empty 23–26, 30, 32, 33;
real 39 and 43.

| Views | What changed | Why |
| --- | --- | --- |
| `seeded-01-home`, `seeded-10-home-toast`, `empty-22-home`, `empty-31-home-toast`, `real-37-home` | The header gains the Settings gear (named "Settings", 44 pt target). | Settings (step 2) |
| `seeded-06-details`, `seeded-07-details-name`, `empty-27-details`, `empty-28-details-name`, `real-40-saved-add-to-calendar` | Details asks "What is it?" (optional, nothing prefilled, "Skip for now"). | Names (step 5) |
| `seeded-08-add-screenshot`, `empty-29-add-screenshot` | A "What's sent and kept" link under the intro. | Privacy note (step 3) |
| `seeded-13-my-week-heard`, `empty-34-my-week-heard` | Gym blocks use the accent colour, with readable text on it. | My week fixes (step 7) |
| `seeded-14-demo-clock`, `empty-35-demo-clock` | "Reset demo" left the clock sheet. It is now in Settings. | Settings (step 2) |
| `real-36-first-run` | "Step 1 of 3", "Skip setup" and the "Where the AI comes in" box. | Onboarding (step 4) |
| `real-38-due-banner`, `real-41-moment-add-to-calendar`, `real-42-calendar-moved`, `seeded-18-moment-no-picture` | A plan with no name is called "Instagram reel" instead of "Saved reel". | Names (step 5) |

## New views (19)

| View | What it shows |
| --- | --- |
| `real-44-onboarding-week` | Onboarding step 2 of 3: My week with "Skip". |
| `real-45-onboarding-save` | Onboarding step 3 of 3: "Turn a save into a plan." with "Skip". |
| `real-46-settings` | Settings: check-in time, evening check-in, AI reading, Privacy, Try the demo. |
| `real-47-settings-delete-confirm` | "Delete all my data?" with "Keep my data" first. |
| `real-48-privacy` | The privacy note: the short version, and what goes to the AI and when. |
| `real-49-privacy-storage` | The privacy note, scrolled: what stays on this phone, and Anthropic. |
| `real-50-home-screen-tip` | The one-time iPhone Safari Home Screen tip with "Why?" and "Got it". |
| `real-51-home-unnamed-plan` | Home with a plan that has no name: "Instagram reel". |
| `real-52-saved-not-a-reel` | A link that isn't a reel: "This isn't a reel, so Gonna can't read it. Name it yourself." |
| `real-53-confirm-no-name-read` | Confirm when the AI found no name: the row is "What is it?" and it says "Not found". |
| `real-54-calendar-renamed` | "Butter & Crumble has a new name" with "Update the calendar event". |
| `real-55-screenshot-offline` | Offline: Continue is disabled, with "You're offline…". |
| `real-56-screenshot-ai-down` | The AI can't be reached: "Try again" and "Name it myself". |
| `real-57-screenshot-unreadable` | An unreadable screenshot: "Name it myself" only. |
| `real-58-screenshot-too-many-tries` | Too many tries: "Try again after 9:28 AM." |
| `real-59-my-week-failed` | My week couldn't be read: the text stays, and the button says "Try again". |
| `real-60-home-read-now` | A plan saved offline: "Not read yet · Read now". |
| `real-61-home-storage-full` | Storage full: "Gonna couldn't save your newest plan." with "Remove pictures from past plans". |
| `seeded-62-demo-settings` | Settings in the demo: "Reset demo data" and its note. |

## Checks

- `pnpm test:visual` against this folder: 62 of 62 identical, on two runs in a row, with 0 outside requests.
- `seeded-17-moment` is identical to `main` and says "Open original reel". A demo plan's
  link is `https://www.instagram.com/`. While this set was made, it first said "Open
  original link". `fromReelApp` in `src/lib/reel-link.ts` fixed that before capture.
