// "Step n of 3" over each first-run step, with a way past it: every step can be skipped.
export function OnboardingBar({
  step,
  action = 'Skip',
  onAction,
}: {
  step: 1 | 2 | 3
  action?: string
  onAction: () => void
}) {
  return (
    <div className="onboarding-bar">
      <p>Step {step} of 3</p>
      <button type="button" className="text-link" onClick={onAction}>
        {action}
      </button>
    </div>
  )
}
