import { useEffect, useState } from 'react'
import { useMode } from '@/hooks/useMode'
import { useStoredState } from '@/hooks/useStoredState'
import { showHomeScreenTip } from '@/lib/home-screen'
import { storageKeys } from '@/lib/storage'

// Real mode: whether Home shows the "Add Gonna to your Home Screen" tip, and its dismissal
// (gonna.real.homeScreenTip, so "Delete all my data" brings it back with the first new plan).
export function useHomeScreenTip(planCount: number) {
  const { mode } = useMode()
  const [dismissed, setDismissed] = useStoredState(storageKeys(mode).homeScreenTip, false)
  const [device, setDevice] = useState({ userAgent: '', standalone: false })
  useEffect(() => {
    setDevice({
      userAgent: navigator.userAgent,
      standalone:
        (navigator as Navigator & { standalone?: boolean }).standalone === true ||
        window.matchMedia('(display-mode: standalone)').matches,
    })
  }, [])
  const show =
    mode === 'real' && showHomeScreenTip({ ...device, planCount, dismissed: dismissed === true })
  return { showTip: show, dismissTip: () => setDismissed(true) }
}
