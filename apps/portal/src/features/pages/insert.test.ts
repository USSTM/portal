import { renderContent, validateContent } from '@usstm/content'
import type { RenderableTreeNode, Tag } from '@usstm/content'
import { describe, expect, it } from 'vitest'

import { fileTag, imageTag, insertTag } from './insert'

/** Every rendered tag with this name. */
function find(node: RenderableTreeNode, name: string): Array<Tag> {
  if (typeof node !== 'object' || node === null || !('name' in node)) return []
  const tag = node as Tag
  return [
    ...(tag.name === name ? [tag] : []),
    ...tag.children.flatMap((child) => find(child, name)),
  ]
}

const AWKWARD = [
  'Plain words',
  'The "Big" one',
  "Science's {best}",
  'Ends the tag %} early',
  '{% callout %}',
  '{% /callout %}',
  'x" /%} <script>alert(1)</script>',
  'href="/evil" label="',
  'Back\\slash\\',
  '\\"',
  'A ` backtick',
  '``` fence',
  '[link](/x) *stars* _under_ $variable',
  'A | pipe',
  'Émoji 🎉 – dash',
]

describe('inserted tags', () => {
  it.each(AWKWARD)('keep %s as text', (text) => {
    for (const body of [
      `Before ${fileTag('/a.pdf', text)} after \` code.`,
      `- ${fileTag('/a.pdf', text)}`,
      `{% callout %}\n${fileTag('/a.pdf', text)}\n{% /callout %}`,
    ]) {
      expect(validateContent(body), body).toEqual([])
      const files = find(renderContent(body), 'File')
      expect(files.map((file) => file.attributes)).toEqual([
        { href: '/a.pdf', label: text },
      ])
    }

    const image = imageTag('/a.webp', text, text)
    expect(validateContent(image), image).toEqual([])
    expect(find(renderContent(image), 'Image')[0].attributes).toEqual({
      src: '/a.webp',
      alt: text,
      caption: text,
    })
  })

  it('puts line breaks and control characters on one line', () => {
    const tag = fileTag('/a.pdf', '  Two\nlines\r\n\tand\u0000more  ')

    expect(tag).toBe('{% file href="/a.pdf" label="Two lines and more" /%}')
  })

  it('writes a decorative image', () => {
    const tag = imageTag('/a.webp', null)

    expect(tag).toBe('{% image src="/a.webp" decorative=true /%}')
    expect(validateContent(tag)).toEqual([])
  })
})

describe('inserting into a body', () => {
  const image = imageTag('/a.webp', 'A lab')

  it('lets a PDF be inserted straight after an image', () => {
    const first = insertTag('', 0, image, true)
    const second = insertTag(
      first.body,
      first.cursor,
      fileTag('/a.pdf', 'Budget'),
      false,
    )

    expect(validateContent(second.body), second.body).toEqual([])
  })

  it.each([
    ['', 0],
    ['One two', 3],
    ['One two', 0],
    ['One two', 7],
    ['One\n', 4],
    ['One\n\nTwo\n', 4],
    ['- a\n- b\n', 4],
  ])('gives a block tag its own line in %j at %i', (body, at) => {
    const result = insertTag(body, at, image, true)

    expect(validateContent(result.body), result.body).toEqual([])
    expect(result.body.slice(0, result.cursor).endsWith(`${image}\n\n`)).toBe(
      true,
    )
  })

  it('does not pile up blank lines', () => {
    expect(insertTag('One\n\nTwo', 5, 'TAG', true).body).toBe(
      'One\n\nTAG\n\nTwo',
    )
    expect(insertTag('One\n\nTwo', 3, 'TAG', true).body).toBe(
      'One\n\nTAG\n\nTwo',
    )
  })

  it('puts an inline tag exactly at the cursor', () => {
    expect(insertTag('Read  now', 5, 'TAG', false)).toEqual({
      body: 'Read TAG now',
      cursor: 8,
    })
  })
})
