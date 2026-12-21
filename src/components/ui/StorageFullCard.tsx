// On Home, when the newest change to the plans couldn't be stored: this browser's storage
// for Gonna is full. Pictures (screenshot thumbnails) take most of the room; removing them
// from past plans retries the save at once (usePlans).
export function StorageFullCard({ onRemovePictures }: { onRemovePictures: () => void }) {
  return (
    <section className="storage-full" role="alert" aria-labelledby="storage-full-title">
      <h2 id="storage-full-title">Gonna couldn’t save your newest plan.</h2>
      <p>This phone’s storage for Gonna is full.</p>
      <button type="button" className="outline-btn" onClick={onRemovePictures}>
        Remove pictures from past plans
      </button>
    </section>
  )
}
