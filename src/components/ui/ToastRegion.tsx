import { useEffect, useState } from 'react'

// One short message at a time: a confirmation ("Week updated.") or, after something is
// removed, the same with Undo. The region is always there so screen readers announce it.
export type Toast = { id: number; message: string; undo?: () => void }

export function ToastRegion({ toast, onClose }: { toast: Toast | null; onClose: () => void }) {
  const [paused, setPaused] = useState(false)
  useEffect(() => {
    if (!toast || paused) return
    const timer = setTimeout(onClose, toast.undo ? 5000 : 3000)
    return () => clearTimeout(timer)
  }, [toast, paused, onClose])
  useEffect(() => setPaused(false), [toast])
  return (
    <div className="toast-region" role="status" aria-live="polite">
      {toast && (
        <div
          className="toast"
          key={toast.id}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
        >
          <span>{toast.message}</span>
          {toast.undo && (
            <button type="button" className="toast-undo" onClick={toast.undo}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  )
}
