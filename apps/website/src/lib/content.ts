// Looks inside a Page's renderable tree, to lay it out in bands.
import type { RenderableTreeNode, Tag } from '@usstm/content'

type Node = RenderableTreeNode

export function isTag(node: Node, ...names: Array<string>): node is Tag {
  return (
    typeof node === 'object' &&
    node !== null &&
    'name' in node &&
    (!names.length || names.includes((node as Tag).name))
  )
}

/** The blocks of a whole body. */
export function blocks(content: Node): Array<Node> {
  return isTag(content) ? content.children : [content].flat()
}

export function textOf(node: Node): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  return isTag(node) ? node.children.map(textOf).join('') : ''
}

export interface Section {
  heading: Tag
  body: Array<Node>
}

/** Splits at each heading of one level. `lead` comes before the first. */
export function splitSections(nodes: Array<Node>, level = 'h2') {
  const lead: Array<Node> = []
  const sections: Array<Section> = []
  for (const node of nodes) {
    if (isTag(node, level)) sections.push({ heading: node, body: [] })
    else (sections.at(-1)?.body ?? lead).push(node)
  }
  return { lead, sections }
}
