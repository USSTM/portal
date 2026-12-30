import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

import {
  MAX_INPUT_PIXELS,
  detectImageFormat,
  oneAtATime,
  toWebp,
} from './image.js'

function image(width: number, height: number, alpha = 1) {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 0, g: 41, b: 86, alpha },
    },
  })
}

describe('image format detection', () => {
  it('recognizes PNG, JPEG, and WebP by content', async () => {
    expect(detectImageFormat(await image(2, 2).png().toBuffer())).toBe('png')
    expect(detectImageFormat(await image(2, 2).jpeg().toBuffer())).toBe('jpeg')
    expect(detectImageFormat(await image(2, 2).webp().toBuffer())).toBe('webp')
  })

  it.each([
    ['SVG', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['XML', '<?xml version="1.0"?><svg/>'],
    ['HTML', '<!doctype html><script>alert(1)</script>'],
    ['GIF', 'GIF89a\u0001\u0000\u0001\u0000'],
    ['HEIC', '\u0000\u0000\u0000\u0018ftypheic'],
    ['PDF', '%PDF-1.7'],
    ['empty', ''],
  ])('does not recognize %s', (_name, content) => {
    expect(detectImageFormat(Buffer.from(content, 'latin1'))).toBeUndefined()
  })
})

describe('image processing', () => {
  it('fits inside the box as WebP without enlarging', async () => {
    const large = await toWebp(await image(1200, 600).png().toBuffer(), 512)
    expect(await sharp(large).metadata()).toMatchObject({
      format: 'webp',
      width: 512,
      height: 256,
    })
    const small = await toWebp(await image(40, 20).jpeg().toBuffer(), 512)
    expect(await sharp(small).metadata()).toMatchObject({
      width: 40,
      height: 20,
    })
  })

  it('keeps transparency', async () => {
    const output = await toWebp(await image(8, 8, 0).png().toBuffer(), 512)
    const { data, info } = await sharp(output)
      .raw()
      .toBuffer({ resolveWithObject: true })

    expect(info.channels).toBe(4)
    expect(data[3]).toBe(0)
  })

  it('removes EXIF, including GPS location', async () => {
    const input = await image(10, 10)
      .jpeg()
      .withExif({
        IFD0: { Copyright: 'SECRET-OWNER' },
        IFD3: {
          GPSLatitudeRef: 'N',
          GPSLatitude: '43/1 39/1 28/1',
          GPSLongitudeRef: 'W',
          GPSLongitude: '79/1 22/1 39/1',
        },
      })
      .toBuffer()
    expect((await sharp(input).metadata()).exif).toBeDefined()
    expect(input.includes('SECRET-OWNER')).toBe(true)

    const output = await toWebp(input, 512)
    const metadata = await sharp(output).metadata()

    expect(metadata.exif).toBeUndefined()
    expect(metadata.xmp).toBeUndefined()
    expect(metadata.icc).toBeUndefined()
    expect(output.includes('SECRET-OWNER')).toBe(false)
    expect(output.includes('Exif')).toBe(false)
  })

  it('turns the image upright before dropping its orientation', async () => {
    const sideways = await image(40, 20)
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer()

    const metadata = await sharp(await toWebp(sideways, 512)).metadata()

    expect(metadata).toMatchObject({ width: 20, height: 40 })
    expect(metadata.orientation).toBeUndefined()
  })

  it('refuses a decompression bomb', async () => {
    const side = Math.ceil(Math.sqrt(MAX_INPUT_PIXELS)) + 1
    const bomb = await image(side, side).png().toBuffer()
    expect(bomb.length).toBeLessThan(1024 * 1024)

    await expect(toWebp(bomb, 512)).rejects.toThrow('exceeds pixel limit')
  }, 30_000)
})

describe('image processing queue', () => {
  it('runs one task at a time, and a failure does not block the next', async () => {
    const started: Array<string> = []
    let fail!: (error: Error) => void
    const first = oneAtATime(() => {
      started.push('first')
      return new Promise<never>((_resolve, reject) => (fail = reject))
    })
    const second = oneAtATime(async () => {
      started.push('second')
      return 'done'
    })

    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(started).toEqual(['first'])
    fail(new Error('broken image'))

    await expect(first).rejects.toThrow('broken image')
    await expect(second).resolves.toBe('done')
    expect(started).toEqual(['first', 'second'])
  })

  it('still converts images after one that cannot be read', async () => {
    const broken = toWebp(Buffer.from('not an image'), 512)
    const good = toWebp(await image(4, 4).png().toBuffer(), 512)

    await expect(broken).rejects.toThrow()
    expect(detectImageFormat(await good)).toBe('webp')
  })
})
