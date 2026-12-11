# Phase 3 snapshots: what changed from Phase 2

`docs/visual/phase-2/` (the set after Phase 2) and `docs/visual/baseline/` (the "before" set)
stay as they are. This folder is the set after Phase 3 (calendar reminders, `/plan/<id>`,
the iOS Shortcut guide). `pnpm test:visual` now compares against this folder.

Captured with `scripts/visual/snapshots.mjs` at 390×844: the same 39 views as Phase 2, plus
4 new real-mode views at Mon, Dec 7, 2026, 9 AM in America/Los_Angeles.

## The 39 Phase 2 views: no change

All 39 are pixel-identical to `docs/visual/phase-2/` (compared by `snapshots.mjs --compare`).
"Add to calendar" is real mode only, so no demo view shows it; the four Phase 2 real-mode
views have no plan on screen with a time (first run, Home, the banner, "Did you make it?").
"Install the iOS Shortcut" stays hidden until the Shortcut's iCloud link is set, so the
first-run screen and Home are unchanged.

## New real-mode views (4)

| View | What it shows |
| --- | --- |
| `real-40-saved-add-to-calendar` | The Saved step right after "Save the plan": "Add to calendar" (calendar icon, 44px tall) under "Saved for Mon, Dec 7, 10 AM". |
| `real-41-moment-add-to-calendar` | The plan's moment card: "Add to calendar" under "Open original reel". |
| `real-42-calendar-moved` | Home after a plan that was added to the calendar moved to next week: "Saved reel moved to Mon, Dec 14, 10 AM", "If your calendar still shows the old time, delete that one.", with "Add the new time" and "Not now". |
| `real-43-plan-not-on-this-phone` | `/plan/<id>` for a plan this browser doesn't have: "This plan isn't on this phone." and "Go to Home". |

## Dec 11, 2026: new wording when a plan in the calendar moves

`real-42-calendar-moved` was captured again; the other 42 images are unchanged. Home's offer
(and the moment card's note, which no snapshot shows) used to say "Your calendar still has
the old time. Delete the old event by hand: a downloaded file can't change it." It now says
"If your calendar still shows the old time, delete that one." Why: on the Mac test, Calendar
replaced the moved event in place (same UID, higher SEQUENCE) instead of adding a second
one, so "delete by hand" was wrong there. Calendars that don't update keep both events, so
the line still covers them.

## Known issue: `seeded-01-home` can be flaky

Once while Phase 3 was being checked (Dec 11, 2026), `pnpm test:visual` reported
`seeded-01-home.png` as different from the approved image: 1,081 pixels in x 24–73,
y 328–377, the 49×49 thumbnail of the first seed plan on demo Home. The next runs matched
exactly, and no Phase 3 change touches the demo's Home. It looks like a capture-timing race
with that seed photo (served from `scripts/visual/fixtures/`), not a change in the app. If
it shows up, rerun before treating it as a real difference.
