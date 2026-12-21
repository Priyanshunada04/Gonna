const maxReelLinkLength = 2048

// Normalises a shared reel link from `/save?u=...`. Accepts only http(s) URLs (a bare
// "instagram.com/reel/..." gets https://), so the link is always safe to use as an href.
// Returns null for anything else.
export function parseReelLink(raw: string | string[] | undefined): string | null {
  let value = (Array.isArray(raw) ? raw[0] : raw)?.trim()
  if (!value || value.length > maxReelLinkLength) return null
  // Tolerate a link that was percent-encoded twice.
  if (/^https?%3A/i.test(value)) {
    try {
      value = decodeURIComponent(value)
    } catch {
      return null
    }
  }
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (!url.hostname.includes('.')) return null
    return url.href
  } catch {
    return null
  }
}

// "instagram.com/reel/C8x..." style label for a reel link.
export function describeReelLink(href: string): { host: string; label: string } {
  try {
    const url = new URL(href)
    const host = url.hostname.replace(/^www\./, '')
    const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '')
    return { host, label: `${host}${path}` }
  } catch {
    return { host: 'the reel', label: href }
  }
}

// What a saved link is: an Instagram reel (or post, IGTV or share link), a TikTok video, or
// any other link, which Gonna can't read and calls a link, not a reel.
export type LinkKind = 'instagram' | 'tiktok' | 'link'
export function linkKind(href: string): LinkKind {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return 'link'
  }
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '')
  const path = url.pathname
  if (host === 'instagram.com' && /^\/(reels?|p|tv|share)\/[^/]/.test(path)) return 'instagram'
  if ((host === 'vm.tiktok.com' || host === 'vt.tiktok.com') && /^\/[^/]/.test(path))
    return 'tiktok'
  if (host === 'tiktok.com' && (/^\/@[^/]+\/video\/[^/]/.test(path) || /^\/t\/[^/]/.test(path)))
    return 'tiktok'
  return 'link'
}
// Any Instagram or TikTok address (a reel, a profile, the home page): still worded as a reel.
// Only another site's link is called a link ("This isn't a reel…").
export function fromReelApp(href: string) {
  try {
    return /(^|\.)(instagram|tiktok)\.com$/.test(new URL(href).hostname.toLowerCase())
  } catch {
    return false
  }
}

// A plan's link when it has no name: "Instagram reel", "TikTok reel" or "Link from x.com".
export function linkLabel(href: string) {
  const kind = linkKind(href)
  if (kind === 'instagram') return 'Instagram reel'
  if (kind === 'tiktok') return 'TikTok reel'
  return `Link from ${describeReelLink(href).host}`
}
