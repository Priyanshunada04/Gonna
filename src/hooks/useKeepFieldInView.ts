import { useEffect, type RefObject } from 'react'

// When the phone keyboard opens, keep the focused field in view above it.
export function useKeepFieldInView(frame: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = frame.current
    if (!element) return
    const onFocus = (event: FocusEvent) => {
      const target = event.target as HTMLElement
      if (!target.matches('input:not([type=file]), textarea')) return
      setTimeout(() => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        target.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' })
      }, 300)
    }
    element.addEventListener('focusin', onFocus)
    return () => element.removeEventListener('focusin', onFocus)
  }, [frame])
}
