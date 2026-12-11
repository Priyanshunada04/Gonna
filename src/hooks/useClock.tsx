import {
  createContext,
  useContext,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import { useStoredState } from '@/hooks/useStoredState'
import { seedNow } from '@/lib/plans'

// "Now" for the whole app, as "YYYY-MM-DDTHH:MM" (the format src/lib/free-time.ts and
// src/lib/outcomes.ts expect). Every screen reads it from useClock().
//
// For now this is the demo clock: it starts at Sun, Nov 15, 7 AM (seedNow), is stored under
// "gonna.now", and only moves when someone sets it. Phase 2 makes it the device's real time.
type Clock = { now: string; setNow: Dispatch<SetStateAction<string>> }

const ClockContext = createContext<Clock | null>(null)

export function ClockProvider({ children }: { children: ReactNode }) {
  const [now, setNow] = useStoredState('gonna.now', seedNow)
  return <ClockContext.Provider value={{ now, setNow }}>{children}</ClockContext.Provider>
}

export function useClock() {
  const clock = useContext(ClockContext)
  if (!clock) throw new Error('useClock() must be used inside <ClockProvider>.')
  return clock
}
