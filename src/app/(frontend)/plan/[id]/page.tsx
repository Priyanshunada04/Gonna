import GonnaApp from '../../GonnaApp'

// /plan/<id>, the link inside a calendar event: opens that plan's moment card in real mode,
// or "This plan isn't on this phone" when this browser doesn't have it.
export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let planId = id
  try {
    planId = decodeURIComponent(id)
  } catch {
    // Not percent-encoded after all: use it as it is.
  }
  return <GonnaApp initialView="plan-link" planId={planId} />
}
