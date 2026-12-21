'use client'

import { useMemo } from 'react'
import { AppViews } from './AppViews'
import { DemoClock } from '@/components/ui/DemoClock'
import { ToastRegion } from '@/components/ui/ToastRegion'
import { type AppProps, useAppState } from '@/hooks/useAppState'
import { ClockProvider } from '@/hooks/useClock'
import { ModeProvider, useMode } from '@/hooks/useMode'
import { SettingsProvider } from '@/hooks/useSettings'

function App(props: AppProps) {
  const app = useAppState(props)
  const { mode, toast, closeToast, setDemoNow, exitDemo, frame } = app
  return (
    <div className="demo-stage">
      <div className="phone-frame" ref={frame}>
        <AppViews app={app} />
        <ToastRegion toast={toast} onClose={closeToast} />
        {mode === 'demo' && <DemoClock setNow={setDemoNow} onExit={exitDemo} />}
      </div>
      <div className="desktop-note">
        <b>Gonna</b>
        <span>Save the plan, not just the reel.</span>
      </div>
    </div>
  )
}

// One app per mode: switching between demo and real mounts it afresh, so the two never share
// data. "Now" comes from the mode's clock (see useClock); every screen reads it from there.
// A shared link or /plan/<id> is used once: after a mode switch or "Delete all my data" the
// app starts afresh at the address it's on now, which by then is /.
function ModeScope(props: AppProps) {
  const { mode, epoch } = useMode()
  const entry = useMemo(
    () => (epoch === 0 || window.location.pathname !== '/' ? props : {}),
    // Only when the app starts afresh.
    [epoch],
  )
  return (
    <ClockProvider key={`${mode}-${epoch}`} mode={mode}>
      <SettingsProvider>
        <App {...entry} />
      </SettingsProvider>
    </ClockProvider>
  )
}

// Until the mode is known (it lives in this browser's storage), an empty frame.
const loadingFrame = (
  <div className="demo-stage">
    <div className="phone-frame" />
    <div className="desktop-note">
      <b>Gonna</b>
      <span>Save the plan, not just the reel.</span>
    </div>
  </div>
)

export default function GonnaApp(props: AppProps) {
  return (
    <ModeProvider loading={loadingFrame} forceReal={!!props.planId}>
      <ModeScope {...props} />
    </ModeProvider>
  )
}
