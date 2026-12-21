// The pictures a plan may show: its own screenshot thumbnail (a data: URL) or one of the
// demo's two sample photos. Pure; unit-tested in seed-images.test.ts.

// The demo's two sample photos, served by Gonna itself (public/demo) rather than Unsplash, so
// the demo asks no other company for anything. Same pictures as before.
export const museumImage = '/demo/museum.jpg'

export const trailImage = '/demo/trail.jpg'

// Where the seed photos used to come from; demo data stored back then is moved to the copies.
const unsplashSeedImages: Record<string, string> = {
  'https://images.unsplash.com/photo-1784588546615-23063accd909?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=82&w=500':
    museumImage,
  'https://images.unsplash.com/photo-1704243439933-df9281fb0e80?crop=entropy&cs=tinysrgb&fit=crop&fm=jpg&q=82&w=500':
    trailImage,
}

// A plan's picture is its own screenshot thumbnail (a data: URL) or a seed plan's photo.
// Plans saved before thumbnails existed carry a stock photo instead; show the link icon.
export const seedImages = new Set([museumImage, trailImage])

export const migratePlans = <P extends { image: string }>(plans: P[]) =>
  plans.map((plan) =>
    unsplashSeedImages[plan.image]
      ? { ...plan, image: unsplashSeedImages[plan.image] }
      : !plan.image || plan.image.startsWith('data:image/') || seedImages.has(plan.image)
        ? plan
        : { ...plan, image: '' },
  )
