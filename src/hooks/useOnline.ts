import { useEffect, useState } from 'react'

// Whether the browser says it's online, kept up to date. Saving never needs it; only the AI
// steps (reading a screenshot, reading My week) wait for it.
export function useOnline() {
  const [online, setOnline] = useState(true)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}
