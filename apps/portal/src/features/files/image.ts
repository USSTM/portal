import sharp from 'sharp'

/** Above any phone camera, far below what would exhaust the host. */
export const MAX_INPUT_PIXELS = 50_000_000

/**
 * The format according to the content. Only these three ever reach the image
 * library, so SVG, GIF, HEIC and disguised files are never parsed.
 */
export function detectImageFormat(bytes: Buffer) {
  if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png'
  if (bytes.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpeg'
  if (
    bytes.toString('latin1', 0, 4) === 'RIFF' &&
    bytes.toString('latin1', 8, 12) === 'WEBP'
  )
    return 'webp'
  return undefined
}

let queue: Promise<unknown> = Promise.resolve()

/**
 * Runs tasks one at a time in this process, in the order given: a large image
 * needs a lot of memory on a small shared server.
 */
export function oneAtATime<T>(task: () => Promise<T>) {
  const result = queue.then(task)
  // A failure reaches its caller but must not stop the tasks behind it.
  queue = result.catch(() => {})
  return result
}

/**
 * Upright, no larger than `size` on either side, WebP, with all metadata
 * (including EXIF GPS) dropped, which is sharp's default. Throws when the image
 * cannot be decoded or has too many pixels.
 */
export function toWebp(bytes: Buffer, size: number) {
  return oneAtATime(() =>
    sharp(bytes, { limitInputPixels: MAX_INPUT_PIXELS })
      .autoOrient()
      .resize(size, size, { fit: 'inside', withoutEnlargement: true })
      .webp()
      .toBuffer(),
  )
}
