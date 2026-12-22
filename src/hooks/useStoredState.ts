import { useEffect, useState } from 'react'

export function useStoredState<T>(key: string, initialValue: T, migrate?: (saved: T) => T) {
  const [value, setValue] = useState<T>(initialValue)
  const [loaded, setLoaded] = useState(false)
  // The last write failed (storage full or blocked); the value is still kept in memory.
  const [saveFailed, setSaveFailed] = useState(false)
  useEffect(() => {
    try {
      const saved = localStorage.getItem(key)
      if (saved) {
        const parsed = JSON.parse(saved) as T
        setValue(migrate ? migrate(parsed) : parsed)
      }
    } catch {
      localStorage.removeItem(key)
    } finally {
      setLoaded(true)
    }
    // `migrate` only matters on the first load, so it's left out of the deps.
  }, [key])
  useEffect(() => {
    if (!loaded) return
    try {
      localStorage.setItem(key, JSON.stringify(value))
      setSaveFailed(false)
    } catch {
      // Storage full or blocked: keep working in memory, and say so (usePlans).
      setSaveFailed(true)
    }
  }, [key, loaded, value])
  // `loaded`: what was stored has been read (until then, value is initialValue).
  return [value, setValue, loaded, saveFailed] as const
}
