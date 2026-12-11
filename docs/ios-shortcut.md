# The iOS Shortcut: save a reel from Instagram

Instagram has no public API for saved posts, so the shared link is Gonna's input. On iPhone,
a Shortcut in the share sheet sends the reel's link to Gonna, which opens on "When do you
want to go?" for that reel. Measured Share → Saved: about 13 seconds.

## Build it

In the Shortcuts app, create a new Shortcut with these four actions, in this order:

1. **Receive URLs from Share Sheet.** In the Shortcut's details, turn on "Show in Share
   Sheet" and limit the input to URLs.
2. **URL Encode** the Shortcut Input.
3. **Text:** `https://gonnaai.vercel.app/save?u=` followed by the URL Encoded Text variable
   (no space between them).
4. **Open URLs** with that Text.

Name it, for example, "Save to Gonna".

## Use it

In Instagram, open a reel, tap Share, open the iPhone share sheet, and choose the Shortcut.
Safari opens Gonna on "When do you want to go?" with the reel's link.

## What /save?u= accepts

`parseReelLink` (`src/lib/reel-link.ts`) takes any http(s) link, with or without a query
string (`?igsh=…`, `utm_*`), encoded once (as step 2 does) or twice. If the link isn't
encoded, anything after a second `&` is cut off, but the reel link itself still works. Tests:
`src/lib/reel-link.test.ts`.

## Sharing the Shortcut

Once it's shared from the Shortcuts app ("Copy iCloud Link"), put the link in
`shortcutInstallUrl` in `src/lib/shortcut.ts`. Until then the "Install the Shortcut" screen
exists (`src/components/screens/InstallShortcutScreen.tsx`) but nothing in the app leads to
it. Once it's set, the first-run screen and Home show "Install the iOS Shortcut".

Not yet confirmed: that the Shortcut passes the link on its own from every Instagram share.
