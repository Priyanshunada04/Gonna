import { Header } from '@/components/ui/Header'
import { Icon } from '@/components/ui/Icon'
import { StatusBar } from '@/components/ui/StatusBar'
import { shortcutAvailable, shortcutInstallUrl } from '@/lib/shortcut'

// "Install the Shortcut": save a reel straight from Instagram's share sheet. Only reachable
// once shortcutInstallUrl is a real iCloud link (see docs/ios-shortcut.md).
export function InstallShortcutScreen({
  onBack,
  onWeek,
}: {
  onBack: () => void
  onWeek: () => void
}) {
  return (
    <div className="screen">
      <StatusBar />
      <Header title="iOS Shortcut" onBack={onBack} onWeek={onWeek} />
      <main className="content shortcut-content">
        <h1>Save reels straight from Instagram.</h1>
        <p className="intro">
          The Shortcut sends a reel’s link to Gonna, which opens on “When do you want to go?”.
        </p>
        <ol className="shortcut-steps">
          <li>Tap “Get the Shortcut”, then “Add Shortcut”.</li>
          <li>In Instagram, tap Share on a reel, then open the iPhone share sheet.</li>
          <li>Choose the Shortcut. Gonna asks when you want to go.</li>
        </ol>
        {shortcutAvailable() && (
          <a
            className="primary-btn"
            href={shortcutInstallUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Get the Shortcut <Icon name="arrow" />
          </a>
        )}
      </main>
    </div>
  )
}
