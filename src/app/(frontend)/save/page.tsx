import { parseReelLink } from '@/lib/reel-link'
import GonnaApp from '../GonnaApp'

// /save?u=<encoded reel link> opens straight on "When do you want to go?".
// Without a usable link it opens "Save a reel", where the link can be pasted.
export default async function SavePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const reelUrl = parseReelLink((await searchParams).u)
  return reelUrl ? (
    <GonnaApp initialView="quick-save" sharedReelUrl={reelUrl} />
  ) : (
    <GonnaApp initialView="save" />
  )
}
