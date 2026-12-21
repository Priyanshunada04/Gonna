import { useState } from 'react'
import { useClock } from '@/hooks/useClock'
import {
  findTimeClash,
  parseOpenHours,
  suggestTimes,
  type Suggestion,
  type TimeClash,
} from '@/lib/free-time'
import {
  formatPlanTime,
  newId,
  otherPlans,
  planLabel,
  type Commitment,
  type Plan,
  type View,
  type WhenChoice,
} from '@/lib/plans'
import {
  emptyExtraction,
  type EditableExtraction,
  type ReelExtraction,
} from '@/lib/reel-extraction'

// Saving a reel, decision first: link → "When?" → the plan is saved → optional details (a
// screenshot the AI reads, or a name) → if those details clash with the chosen time, offer
// a better one.
export function useSaveFlow({
  sharedReelUrl,
  plans,
  setPlans,
  updatePlan,
  commitments,
  say,
  setView,
  setSelectedPlanId,
}: {
  sharedReelUrl?: string
  plans: Plan[]
  setPlans: (plans: Plan[]) => void
  updatePlan: (id: string, changes: Partial<Plan>) => void
  commitments: Commitment[]
  say: (message: string) => void
  setView: (view: View) => void
  setSelectedPlanId: (id: string) => void
}) {
  const { now } = useClock()
  // The reel being saved, from /save?u= or the link screen. Cleared once the plan exists.
  const [reelUrl, setReelUrl] = useState(sharedReelUrl ?? '')
  // The just-saved plan the details step (screenshot or name) is filling in.
  const [detailsPlanId, setDetailsPlanId] = useState<string | null>(null)
  // After details: the chosen time clashes with them, and a better time to offer.
  const [reschedule, setReschedule] = useState<{
    planId: string
    clash: TimeClash
    suggestion: Suggestion
  } | null>(null)
  const [extraction, setExtraction] = useState<ReelExtraction>(emptyExtraction)
  const [analysisFailed, setAnalysisFailed] = useState(false)
  // AI reading is off (Settings): the details are typed, nothing was read.
  const [typingDetails, setTypingDetails] = useState(false)
  const [screenshotPreview, setScreenshotPreview] = useState('')
  // Small JPEG of the analyzed screenshot, kept with the plan. '' when none could be made.
  const [screenshotThumbnail, setScreenshotThumbnail] = useState('')
  // The screenshot step was opened by "Read now" on Home (its back button goes Home).
  const [readingLater, setReadingLater] = useState(false)
  const detailsPlan = plans.find(({ id }) => id === detailsPlanId)

  const onAnalyzed = (
    result: ReelExtraction,
    failed: boolean,
    preview: string,
    thumbnail: string,
  ) => {
    setExtraction(result)
    setAnalysisFailed(failed)
    setTypingDetails(false)
    setScreenshotPreview(preview)
    setScreenshotThumbnail(thumbnail)
  }

  // AI reading off: the same details form, empty, with no screenshot sent.
  const typeDetails = () => {
    setExtraction(emptyExtraction())
    setAnalysisFailed(false)
    setTypingDetails(true)
    setScreenshotPreview('')
    setScreenshotThumbnail('')
    setView('confirm')
  }

  // Decision first: the plan exists as soon as a time is picked. Details are optional.
  const saveReel = ({ when, freeUntil }: WhenChoice) => {
    if (!reelUrl) return
    const plan: Plan = {
      id: newId('reel'),
      title: '',
      type: '',
      area: '',
      detail: '',
      when,
      freeUntil,
      pushCount: 0,
      outcome: 'planned',
      image: '',
      reelUrl,
      savedAt: now,
      ...(navigator.onLine ? {} : { savedOffline: true }),
    }
    setPlans([...plans, plan])
    setSelectedPlanId(plan.id)
    setDetailsPlanId(plan.id)
    setReelUrl('')
    setReadingLater(false)
    setView('details')
  }

  // "Not read yet · Read now" on Home, for a plan saved offline.
  const readNow = (id: string) => {
    setDetailsPlanId(id)
    setReadingLater(true)
    setView('add-screenshot')
  }

  // The confirmation was shown right after "Save the plan"; the notification waits for the
  // check-in window (see setDemoNow).
  const finishDetails = (changes?: Partial<Plan>, message?: string) => {
    if (detailsPlan && changes) updatePlan(detailsPlan.id, { ...changes, savedOffline: false })
    setDetailsPlanId(null)
    setView('home')
    if (message) say(message)
  }

  const saveDetails = (values: EditableExtraction) => {
    if (!detailsPlan) return
    const details: Partial<Plan> = {
      title: values.name.trim() || detailsPlan.title,
      type: values.type.trim(),
      area: values.area.trim(),
      hours: values.hours.trim(),
      detail: [values.hours.trim(), values.cost.trim(), values.dates.trim()]
        .filter(Boolean)
        .join(' · '),
      image: screenshotThumbnail || detailsPlan.image,
      savedOffline: false,
    }
    const plan = { ...detailsPlan, ...details }
    // Only if the chosen time clashes with what the details say: offer the best fitting time.
    const others = otherPlans(plans, plan.id)
    const hours = parseOpenHours(plan.hours)
    const clash = findTimeClash({ ...plan, hours, commitments, plans: others })
    const better =
      clash &&
      suggestTimes({ now, commitments, plans: others, type: plan.type, hours, count: 1 })[0]
    if (clash && better) {
      updatePlan(plan.id, details)
      setDetailsPlanId(null)
      setReschedule({ planId: plan.id, clash, suggestion: better })
      setView('reschedule')
      return
    }
    finishDetails(details, 'Details saved.')
  }

  const moveToSuggestion = () => {
    if (!reschedule) return
    const plan = plans.find(({ id }) => id === reschedule.planId)
    updatePlan(reschedule.planId, {
      when: reschedule.suggestion.when,
      freeUntil: reschedule.suggestion.freeUntil,
    })
    setReschedule(null)
    setView('home')
    say(`Moved ${plan ? planLabel(plan) : 'it'} to ${formatPlanTime(reschedule.suggestion.when)}.`)
  }

  const resetSaveFlow = () => {
    setDetailsPlanId(null)
    setReschedule(null)
    setReelUrl('')
  }

  return {
    readNow,
    readingLater,
    reelUrl,
    setReelUrl,
    detailsPlan,
    reschedule,
    setReschedule,
    extraction,
    analysisFailed,
    typingDetails,
    screenshotPreview,
    onAnalyzed,
    typeDetails,
    saveReel,
    finishDetails,
    saveDetails,
    moveToSuggestion,
    resetSaveFlow,
  }
}
