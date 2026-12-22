import { fromReelApp, linkLabel } from './reel-link.ts'

// What a plan is called. A plan is saved without a name; it gets one from the screenshot
// read, "What is it?" or the details form. Until then it is shown by what the read found
// (type · area), else by its link. Pure; unit-tested in plan-name.test.ts.

// Before Phase 4, an unnamed plan was stored with this title. It still means "no name".
export const oldPlaceholderTitle = 'Saved reel'

type Named = { title: string; type: string; area: string; reelUrl?: string }

export const hasName = (title: string) => {
  const name = title.trim()
  return name !== '' && name !== oldPlaceholderTitle
}

// "Bakery · Mission": what a read (or the details form) found, without a name.
export function readLabel({ type, area }: Pick<Named, 'type' | 'area'>) {
  const kind = type.trim()
  return [kind && kind[0].toUpperCase() + kind.slice(1), area.trim()].filter(Boolean).join(' · ')
}

// The name everywhere a plan is shown: its name, else what was read, else its link.
export function planLabel(plan: Named) {
  if (hasName(plan.title)) return plan.title.trim()
  return readLabel(plan) || (plan.reelUrl ? linkLabel(plan.reelUrl) : '') || 'Gonna plan'
}

// "reel" or "link", for copy like "Open original reel": a link only from another site.
export const linkNoun = (plan: Pick<Named, 'reelUrl'>) =>
  plan.reelUrl && !fromReelApp(plan.reelUrl) ? 'link' : 'reel'
