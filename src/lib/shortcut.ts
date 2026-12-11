// The iOS Shortcut that saves a reel from Instagram's share sheet (docs/ios-shortcut.md).
// Its iCloud link goes here once it's published. Until it's a real iCloud Shortcuts link,
// every way to reach the "Install the Shortcut" screen stays hidden.
export const shortcutInstallUrl = ''

export const shortcutAvailable = (url: string = shortcutInstallUrl) =>
  /^https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32}\/?$/i.test(url.trim())
