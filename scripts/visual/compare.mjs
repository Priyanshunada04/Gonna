// Pixel-by-pixel comparison of two snapshot sets (`snapshots.mjs --compare <before> <after>`):
// every PNG is decoded in Chrome and must match exactly. Exits 1 if any differs.
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'

export async function compareSets(before, after, launch) {
  if (!before || !after) {
    console.error('Usage: --compare <before dir> <after dir>')
    process.exit(1)
  }
  const pngs = async (dir) => (await readdir(dir)).filter((name) => name.endsWith('.png')).sort()
  const [a, b] = [await pngs(before), await pngs(after)]
  const browser = await launch()
  const page = await browser.newPage()
  let failures = 0
  for (const name of [...new Set([...a, ...b])].sort()) {
    if (!a.includes(name) || !b.includes(name)) {
      console.log(`FAIL  ${name}  (only in ${a.includes(name) ? before : after})`)
      failures++
      continue
    }
    const load = async (dir) =>
      `data:image/png;base64,${(await readFile(path.join(dir, name))).toString('base64')}`
    // Decode both in Chrome and compare every pixel; report how many differ and where.
    const result = await page.evaluate(
      async ([first, second]) => {
        const pixels = async (src) => {
          const image = new Image()
          image.src = src
          await image.decode()
          const canvas = new OffscreenCanvas(image.width, image.height)
          const context = canvas.getContext('2d')
          context.drawImage(image, 0, 0)
          return {
            width: image.width,
            height: image.height,
            data: context.getImageData(0, 0, image.width, image.height).data,
          }
        }
        const [x, y] = [await pixels(first), await pixels(second)]
        if (x.width !== y.width || x.height !== y.height)
          return { size: `${x.width}×${x.height} vs ${y.width}×${y.height}` }
        let count = 0
        let box = null
        for (let i = 0; i < x.data.length; i += 4) {
          if (
            x.data[i] === y.data[i] &&
            x.data[i + 1] === y.data[i + 1] &&
            x.data[i + 2] === y.data[i + 2] &&
            x.data[i + 3] === y.data[i + 3]
          )
            continue
          count++
          const [px, py] = [(i / 4) % x.width, Math.floor(i / 4 / x.width)]
          box = box
            ? [
                Math.min(box[0], px),
                Math.min(box[1], py),
                Math.max(box[2], px),
                Math.max(box[3], py),
              ]
            : [px, py, px, py]
        }
        return { count, box }
      },
      [await load(before), await load(after)],
    )
    const ok = !result.size && result.count === 0
    if (!ok) failures++
    console.log(
      `${ok ? 'SAME' : 'FAIL'}  ${name}${
        result.size
          ? `  (size ${result.size})`
          : result.count
            ? `  (${result.count} pixels differ in ${result.box.join(',')})`
            : ''
      }`,
    )
  }
  await browser.close()
  console.log(
    `\n${failures ? `${failures} DIFFERENT` : 'All snapshots identical'} (${b.length} compared)`,
  )
  process.exit(failures ? 1 : 0)
}
