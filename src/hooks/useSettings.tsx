import { createContext, useContext, type ReactNode } from 'react'
import { useMode } from '@/hooks/useMode'
import { useStoredState } from '@/hooks/useStoredState'
import { cleanSettings, defaultSettings, type Settings } from '@/lib/settings'
import { storageKeys } from '@/lib/storage'

// The Settings screen's choices (src/lib/settings.ts), per mode: gonna.<mode>.settings.
type SettingsState = {
  settings: Settings
  changeSettings: (changes: Partial<Settings>) => void
}

const SettingsContext = createContext<SettingsState | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { mode } = useMode()
  const [settings, setSettings] = useStoredState<Settings>(
    storageKeys(mode).settings,
    defaultSettings,
    cleanSettings,
  )
  const changeSettings = (changes: Partial<Settings>) =>
    setSettings((current) => ({ ...current, ...changes }))
  return (
    <SettingsContext.Provider value={{ settings, changeSettings }}>
      {children}
    </SettingsContext.Provider>
  )
}

export function useSettings() {
  const state = useContext(SettingsContext)
  if (!state) throw new Error('useSettings() must be used inside <SettingsProvider>.')
  return state
}
