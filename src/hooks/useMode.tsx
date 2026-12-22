import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import {
  deleteRealData,
  firstRunKey,
  hasRealData,
  migrateLegacyKeys,
  modeKey,
  readMode,
  type Mode,
} from '@/lib/storage'

// Real mode (the default) or demo mode, read once on the client before anything renders,
// so the app never flashes the wrong screen or mixes demo data with real plans.
type ModeState = {
  mode: Mode
  // Real mode shows the first-run screen until it's answered (or there's real data).
  firstRunDone: boolean
  enterDemo: () => void
  exitDemo: () => void
  finishFirstRun: () => void
  // "Delete all my data" (real mode): empties real mode and starts again at the first run.
  deleteAllData: () => void
  // Goes up each time the app starts afresh (a mode switch or a delete), so it remounts.
  epoch: number
}

const ModeContext = createContext<ModeState | null>(null)

const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Storage blocked: the choice lasts until the page is closed.
  }
}

export function ModeProvider({
  children,
  loading,
  forceReal,
}: {
  children: ReactNode
  loading: ReactNode
  // /plan/<id>: a calendar link always opens a real plan, so it leaves the demo.
  forceReal?: boolean
}) {
  const [state, setState] = useState<{ mode: Mode; firstRunDone: boolean } | null>(null)
  const [epoch, setEpoch] = useState(0)

  useEffect(() => {
    let mode: Mode = 'real'
    let firstRunDone = false
    try {
      migrateLegacyKeys(localStorage)
      mode = readMode(localStorage, window.location.search)
      firstRunDone = localStorage.getItem(firstRunKey) === '1' || hasRealData(localStorage)
    } catch {
      // Storage blocked: real mode, from the start.
    }
    const url = new URL(window.location.href)
    if (url.searchParams.get('demo') === '1') {
      store(modeKey, 'demo')
      url.searchParams.delete('demo')
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`)
    }
    if (forceReal && mode === 'demo') {
      mode = 'real'
      store(modeKey, 'real')
    }
    setState({ mode, firstRunDone })
    // Read once, on the first render.
  }, [])

  if (!state) return <>{loading}</>

  const finishFirstRun = () => {
    store(firstRunKey, '1')
    setState((current) => current && { ...current, firstRunDone: true })
  }
  const value: ModeState = {
    ...state,
    epoch,
    finishFirstRun,
    enterDemo: () => {
      store(modeKey, 'demo')
      store(firstRunKey, '1')
      setState({ mode: 'demo', firstRunDone: true })
      setEpoch((count) => count + 1)
    },
    exitDemo: () => {
      store(modeKey, 'real')
      setState((current) => current && { ...current, mode: 'real' })
      setEpoch((count) => count + 1)
    },
    deleteAllData: () => {
      try {
        deleteRealData(localStorage)
      } catch {
        // Storage blocked: nothing was kept, so there's nothing to delete.
      }
      setState({ mode: 'real', firstRunDone: false })
      setEpoch((count) => count + 1)
    },
  }
  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>
}

export function useMode() {
  const mode = useContext(ModeContext)
  if (!mode) throw new Error('useMode() must be used inside <ModeProvider>.')
  return mode
}
