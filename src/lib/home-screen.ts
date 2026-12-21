// Home's one-time tip on iPhone Safari: add Gonna to the Home Screen, because Safari deletes
// a site's stored data after 7 days of use without a visit, and Home Screen web apps keep
// their own count (WebKit: "7-Day Cap on All Script-Writeable Storage"). Pure; unit-tested in
// home-screen.test.ts.

// Safari on an iPhone, not another iPhone browser (Chrome, Firefox, Edge, Opera, Google app),
// which says so in its user agent.
export function isIphoneSafari(userAgent: string) {
  return (
    /\biPhone\b/.test(userAgent) &&
    /\bSafari\//.test(userAgent) &&
    !/\b(CriOS|FxiOS|EdgiOS|OPiOS|GSA)\//.test(userAgent)
  )
}

// Show it after the first saved plan, on iPhone Safari outside the Home Screen, until it's
// dismissed (or its link is followed).
export const showHomeScreenTip = ({
  userAgent,
  standalone,
  planCount,
  dismissed,
}: {
  userAgent: string
  standalone: boolean
  planCount: number
  dismissed: boolean
}) => planCount > 0 && !dismissed && !standalone && isIphoneSafari(userAgent)
