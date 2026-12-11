export const uploadMaxEdge = 1600

export const uploadJpegQuality = 0.85

export const thumbnailWidth = 400

export const thumbnailMaxBytes = 60 * 1024

export const thumbnailQualities = [0.72, 0.6, 0.48]

// Paints `source` onto a white canvas at `scale` (JPEG has no alpha, so transparent
// PNG/WebP areas come out white instead of black). Null if there's no 2D context.
export function drawScaled(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  scale: number,
) {
  const width = Math.max(1, Math.round(sourceWidth * scale))
  const height = Math.max(1, Math.round(sourceHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)
  return canvas
}

export async function decodeImage(objectURL: string) {
  const image = new window.Image()
  image.decoding = 'async'
  image.src = objectURL
  await image.decode()
  return image
}

// Downscale to at most 1600px on the long edge and re-encode as JPEG so uploads
// stay well under Vercel's 4.5 MB request body limit. Falls back to the original
// file if the browser can't decode or encode it; the server still enforces 8 MB.
export async function prepareScreenshotUpload(file: File): Promise<File> {
  const objectURL = URL.createObjectURL(file)
  try {
    const image = await decodeImage(objectURL)
    const scale = Math.min(1, uploadMaxEdge / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = drawScaled(image, image.naturalWidth, image.naturalHeight, scale)
    if (!canvas) return file

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', uploadJpegQuality),
    )
    if (!blob) return file
    const name = `${file.name.replace(/\.[^.]+$/, '') || 'screenshot'}.jpg`
    return new File([blob], name, { type: 'image/jpeg' })
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(objectURL)
  }
}

// Bytes of JPEG inside a base64 data: URL.
export const dataURLBytes = (dataURL: string) => {
  const base64 = dataURL.slice(dataURL.indexOf(',') + 1)
  return Math.floor((base64.length * 3) / 4) - (base64.match(/=+$/)?.[0].length ?? 0)
}

// A ~400px-wide JPEG data: URL of the screenshot, small enough (≤ 60 KB) to keep with
// the plan in localStorage. Steps the quality down, then the size. '' if it can't be made.
export async function makeScreenshotThumbnail(file: File): Promise<string> {
  const objectURL = URL.createObjectURL(file)
  try {
    const image = await decodeImage(objectURL)
    let canvas = drawScaled(
      image,
      image.naturalWidth,
      image.naturalHeight,
      Math.min(1, thumbnailWidth / image.naturalWidth),
    )
    for (let attempt = 0; canvas && attempt < 4; attempt++) {
      for (const quality of thumbnailQualities) {
        const dataURL = canvas.toDataURL('image/jpeg', quality)
        if (dataURL.startsWith('data:image/jpeg') && dataURLBytes(dataURL) <= thumbnailMaxBytes) {
          return dataURL
        }
      }
      canvas = drawScaled(canvas, canvas.width, canvas.height, 0.75)
    }
    return ''
  } catch {
    return ''
  } finally {
    URL.revokeObjectURL(objectURL)
  }
}
