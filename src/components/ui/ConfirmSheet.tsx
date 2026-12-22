import { type KeyboardEvent, type ReactNode, useEffect, useRef } from 'react'
import { PrimaryButton } from '@/components/ui/PrimaryButton'

// An in-app "Are you sure?" sheet (not a browser dialog). The safe choice is the primary
// button and has focus; Tab stays inside the sheet; Escape and the backdrop cancel. Focus goes
// back to whatever opened it.
export function ConfirmSheet({
  title,
  children,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: {
  title: string
  children: ReactNode
  confirmLabel: string
  cancelLabel: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const sheet = useRef<HTMLElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    sheet.current?.querySelector<HTMLButtonElement>('.primary-btn')?.focus()
    return () => opener?.focus()
  }, [])
  const keepFocusInside = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return onCancel()
    if (event.key !== 'Tab') return
    const buttons = [...(sheet.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
    const [first, last] = [buttons[0], buttons.at(-1)]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }
  return (
    <div className="clock-backdrop" role="presentation" onClick={onCancel}>
      <section
        ref={sheet}
        className="clock-sheet confirm-sheet"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-body"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={keepFocusInside}
      >
        <h2 id="confirm-title">{title}</h2>
        <div id="confirm-body">{children}</div>
        <div className="choice-stack">
          <PrimaryButton onClick={onCancel}>{cancelLabel}</PrimaryButton>
          <button type="button" className="outline-btn danger" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </section>
    </div>
  )
}
