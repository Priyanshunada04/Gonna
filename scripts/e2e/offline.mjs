// A backstop that keeps the browser checks off the internet. The app serves its own fonts
// (public/fonts) and seed photos (public/demo) and rewrites the old Unsplash seed URLs, so
// nothing should reach these routes; if something does, the old photo comes from
// scripts/visual/fixtures and Google Fonts gets an empty stylesheet instead of a network
// stall.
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
