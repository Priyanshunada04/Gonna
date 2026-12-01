import { useCallback, useState } from 'react'
import type { Toast } from '@/components/ui/ToastRegion'

// The one toast: one message at a time; a new one replaces the last. With `undo`, the toast
// offers Undo, which runs it and confirms "Undone."
export function useToast() {
  const [toast, setToast] = useState<Toast | null>(null)

  const say = (message: string, undo?: () => void) =>
    setToast({
      id: Date.now(),
      message,
      undo:
        undo &&
        (() => {
          undo()
          setToast({ id: Date.now(), message: 'Undone.' })
        }),
    })
  const closeToast = useCallback(() => setToast(null), [])

  return { toast, say, closeToast }
}
