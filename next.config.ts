import type { NextConfig } from 'next'
import path from 'path'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(__filename)

// Figma Make serves `next dev` from a per-sandbox cross-origin host. Next blocks
// its dev resources unless that origin is allowed. Dev-only; ignored by `next build`.
const makePublicPreviewOrigin = (() => {
  const publicURL = process.env.FIGMA_PUBLIC_URL
  if (!publicURL) return undefined

  try {
    return new URL(publicURL).host
  } catch {
    return undefined
  }
})()

const siteURL =
  process.env.FIGMA_PUBLIC_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : 'http://localhost:3000')

const nextConfig: NextConfig = {
  turbopack: {
    root: path.resolve(dirname),
  },
  images: {
    // Images are remote Unsplash URLs or local data: previews; serve them as-is.
    unoptimized: true,
  },
  // Don't block publishing or preview deploys on errors if the emitted JS is valid
  typescript: {
    ignoreBuildErrors: true,
  },
  allowedDevOrigins: makePublicPreviewOrigin ? [makePublicPreviewOrigin] : [],
  env: {
    // Public values only. Anything listed here is inlined into the browser bundle.
    // Secrets such as OPENAI_API_KEY must be read from process.env in server code.
    NEXT_PUBLIC_SITE_URL: siteURL,
  },
}

export default nextConfig
