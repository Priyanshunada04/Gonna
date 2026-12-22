// Home, iPhone Safari only, once (see src/lib/home-screen.ts): why to add Gonna to the Home
// Screen, with the privacy note's storage section behind the link.
export function HomeScreenTip({
  onMore,
  onDismiss,
}: {
  onMore: () => void
  onDismiss: () => void
}) {
  return (
    <section className="home-tip" aria-label="Tip">
      <p>
        Add Gonna to your Home Screen so Safari doesn’t clear your plans after 7 days without use.
      </p>
      <div className="home-tip-actions">
        <button type="button" className="text-link" onClick={onMore}>
          Why?
        </button>
        <button type="button" className="text-link" onClick={onDismiss}>
          Got it
        </button>
      </div>
    </section>
  )
}
