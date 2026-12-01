# Phase 2 snapshots: what changed from the baseline

`docs/visual/baseline/` is the "before" set (Phase 1, demo clock only) and stays as it is.
This folder is the set after Phase 2 (real time, with the demo kept as a mode).
`pnpm test:visual` now compares against this folder.

Captured with `scripts/visual/snapshots.mjs` at 390×844: the 35 demo views (seeded and
empty) in demo mode, plus 4 new real-mode views at fixed times in America/Los_Angeles.

## Demo views (35): only the bottom-right corner changed

Every demo view differs from the baseline only in the bottom-right corner (x 243–389,
y 772–843, at most about 9,800 pixels). That corner now holds the demo's new pill: an
orange "Demo" label and "Exit" (read by screen readers as "Exit demo"). It sits across from
the demo clock, which is unchanged. Nothing else on any demo screen moved.

| Views | Changed area | Why |
| --- | --- | --- |
| All seeded and empty views except the three below | x 243–389, y 772–843 | The "Demo · Exit" pill |
| `*-demo-clock` (the clock sheet is open) | x 250–389, y 785–843 | The same pill, under the sheet's backdrop |
| `seeded-16-lock-notification` | x 247–386, y 782–843 | The same pill, on the lock screen |
| `seeded-17-moment`, `seeded-18-moment-no-picture` | x 258–382, y 773–843 | The same pill, partly behind the moment card's buttons |

## New real-mode views (4)

| View | What it shows |
| --- | --- |
| `real-36-first-run` | The first open in real mode: one sentence on what Gonna does, "Set up my week" and "Try the demo". No demo clock. |
| `real-37-home` | Real Home after setting up: "Good morning." with no name, nothing seeded. |
| `real-38-due-banner` | A plan saved for 10 AM, opened at 9:40 AM: the moment card as a banner at the top of Home, "Starts in 20 min", with "Not now". |
| `real-39-did-you-make-it-next-day` | The plan's evening was missed; opening the app the next morning asks "Did you make it?", labeled "Planned for Monday morning". |
