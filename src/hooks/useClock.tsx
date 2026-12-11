import {
  createContext,
  useContext,
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { useStoredState } from '@/hooks/useStoredState'
import { formatLocal, realClockTickMs } from '@/lib/clock'
import { seedNow } from '@/lib/plans'
import { storageKeys, type Mode } from '@/lib/storage'

// "Now" for the whole app, as "YYYY-MM-DDTHH:MM" (the format src/lib/free-time.ts and
// src/lib/outcomes.ts expect). Every screen reads it from useClock().
//
// Real mode: the device's local time, re-read every 30 seconds and at once when the app
// comes back to the foreground. Tests control it through the browser's clock.
// Demo mode: the demo clock. It starts at Sun, Nov 15, 7 AM (seedNow), is stored under
// "gonna.demo.now", and only moves when someone sets it.
type Clock = { now: string; setNow: Dispatch<SetStateAction<string>> }

const ClockContext = createContext<Clock | null>(null)

function RealClock({ children }: { children: ReactNode }) {
  const [now, setNow] = useState(() => formatLocal(new Date()))
  useEffect(() => {
    const tick = () => setNow(formatLocal(new Date()))
    const interval = window.setInterval(tick, realClockTickMs)
    const onVisible = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', tick)
    }
  }, [])
  // Real time can't be set; only the demo clock moves by hand.
  return <ClockContext.Provider value={{ now, setNow: () => {} }}>{children}</ClockContext.Provider>
}

function DemoClockState({ children }: { children: ReactNode }) {
  const [now, setNow] = useStoredState(storageKeys('demo').now, seedNow)
  return <ClockContext.Provider value={{ now, setNow }}>{children}</ClockContext.Provider>
}

export function ClockProvider({ mode, children }: { mode: Mode; children: ReactNode }) {
  return mode === 'demo' ? (
    <DemoClockState>{children}</DemoClockState>
  ) : (
    <RealClock>{children}</RealClock>
  )
}

export function useClock() {
  const clock = useContext(ClockContext)
  if (!clock) throw new Error('useClock() must be used inside <ClockProvider>.')
  return clock
}
