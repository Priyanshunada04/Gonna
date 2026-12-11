import { useEffect } from 'react'
import { type Plan, type View } from '@/lib/plans'

// What the address opened the app on: /save?u=<reel link> or /plan/<id>.
export function useEntryRoute({
  initialView,
  view,
  setView,
  plans,
  loaded,
  planId,
}: {
  initialView: View
  view: View
  setView: (view: View) => void
  plans: Plan[]
  // The plans have been read from storage.
  loaded: boolean
  planId?: string
}) {
  // Once the shared link has been used (or left), drop ?u= so a refresh can't save it twice.
  useEffect(() => {
    if (view !== initialView && window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
  }, [initialView, view])

  // /plan/<id>: once the plans are read, that plan's moment card, or plan-missing.
  useEffect(() => {
    if (view !== 'plan-link' || !loaded) return
    setView(plans.some(({ id }) => id === planId) ? 'moment' : 'plan-missing')
    // setView is a state setter.
  }, [view, loaded, plans, planId])
}
