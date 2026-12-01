// Keeps the browser checks off the internet: the seed plans' Unsplash photos come from
// scripts/visual/fixtures and Google Fonts gets an empty stylesheet (the browser falls back
// to system fonts). No check looks at fonts or photo pixels, and a slow or dropped network
// can otherwise stall a page's "load" event for 30 seconds.
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const fixtures = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../visual/fixtures')
const photos = { 'photo-1784588546615': 'museum.jpg', 'photo-1704243439933': 'trail.jpg' }

export async function serveExternalLocally(page) {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  )
  await page.route('https://images.unsplash.com/**', async (route) => {
    const id = Object.keys(photos).find((key) => route.request().url().includes(key))
    if (!id) return route.abort()
    return route.fulfill({
      status: 200,
      contentType: 'image/jpeg',
      body: await readFile(path.join(fixtures, photos[id])),
    })
  })
}
