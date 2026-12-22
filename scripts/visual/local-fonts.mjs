// The app serves Archivo and Inter itself now (public/fonts, src/styles/fonts.css); this is a
// backstop that serves the Google Fonts URL from scripts/visual/fixtures/fonts if anything
// still asks for it, so a snapshot never depends on the network. google-fonts.css is the stylesheet Google sends to
// desktop Chrome for the URL in src/app/(frontend)/styles.css, kept verbatim; each woff2 it
// names is served from the file with the same name; one it doesn't have falls through to
// snapshots.mjs, which refuses it. Both fonts are SIL Open Font License (OFL-*.txt).
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/fonts')

// Fixed rasterising, so text comes out the same on every run and machine.
export const renderFlags = [
  '--font-render-hinting=none',
  '--disable-lcd-text',
  '--force-color-profile=srgb',
]

export async function serveFontsLocally(page) {
  await page.route('https://fonts.googleapis.com/**', async (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/css; charset=utf-8',
      body: await readFile(path.join(dir, 'google-fonts.css')),
    }),
  )
  await page.route('https://fonts.gstatic.com/**', async (route) => {
    const name = path.basename(new URL(route.request().url()).pathname)
    const body = await readFile(path.join(dir, name)).catch(() => null)
    if (!body) return route.fallback()
    return route.fulfill({ status: 200, contentType: 'font/woff2', body })
  })
}
