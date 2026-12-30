import Markdoc from '@markdoc/markdoc'
import type {
  Config,
  Node,
  Schema,
  SchemaAttribute,
  ValidationError,
} from '@markdoc/markdoc'

import { embedUrl, isSafeFileUrl, isSafeLink } from './links'

export const CALLOUT_KINDS = ['note', 'warning', 'important'] as const

function invalid(message: string): Array<ValidationError> {
  return [{ id: 'attribute-value-invalid', level: 'error', message }]
}

/** A string attribute that must also pass `accepts`. */
function checked(
  accepts: (value: string) => boolean,
  message: string,
  required = true,
): SchemaAttribute {
  return {
    type: String,
    required,
    // A value of another type is already reported by `type`.
    validate: (value: unknown) =>
      typeof value !== 'string' || accepts(value) ? [] : invalid(message),
  }
}

const text = (name: string) =>
  checked((value) => value.trim() !== '', `'${name}' cannot be empty.`)

const link = checked(
  isSafeLink,
  'Links must start with https://, mailto:, tel:, /, or #, without spaces or backslashes.',
)

const fileUrl = checked(
  isSafeFileUrl,
  'Images and files must start with https:// or /, without spaces or backslashes.',
)

/** A tag that must be on its own line. */
function block(render: string, schema: Schema = {}): Schema {
  return { render, inline: false, selfClosing: true, ...schema }
}

const embed: Schema = block('Embed', {
  attributes: {
    src: checked(
      (value) => embedUrl(value) !== null,
      'Embeds must be an https:// address on YouTube (/embed/ links) or Google Docs, Calendar, or Drive.',
    ),
    title: text('title'),
  },
  transform(node, config) {
    const attributes = node.transformAttributes(config)
    return new Markdoc.Tag('Embed', {
      ...attributes,
      src: embedUrl(attributes.src),
    })
  },
})

/**
 * The tags and node rules for Page content. Render it with `renderContent`,
 * which also applies the checks a Markdoc config cannot express.
 */
export const markdocConfig: Config = {
  tags: {
    button: {
      render: 'Button',
      selfClosing: true,
      attributes: { label: text('label'), href: link },
    },
    image: block('Image', {
      attributes: {
        src: fileUrl,
        // Required unless the image says it is decorative.
        alt: { type: String },
        decorative: { type: Boolean },
        caption: { type: String },
      },
      validate(node: Node) {
        const { alt, decorative } = node.attributes
        if (decorative === true)
          return alt === undefined || alt === ''
            ? []
            : invalid('A decorative image has no alt text. Remove one.')
        if (alt === undefined)
          return invalid("Describe it with 'alt', or add decorative=true.")
        return typeof alt === 'string' && !alt.trim()
          ? invalid("'alt' cannot be empty.")
          : []
      },
    }),
    file: {
      render: 'File',
      selfClosing: true,
      attributes: { href: fileUrl, label: text('label') },
    },
    callout: {
      render: 'Callout',
      inline: false,
      attributes: {
        kind: {
          type: String,
          default: 'note',
          matches: [...CALLOUT_KINDS],
        },
      },
    },
    embed,
    question: {
      render: 'Question',
      inline: false,
      attributes: { title: text('title') },
      validate: (node: Node) =>
        node.children.length ? [] : invalid('Write the answer inside the tag.'),
    },
    events: block('Events'),
    clubs: block('Clubs'),
    board: block('Board'),
    'contact-form': block('ContactForm'),
  },
  nodes: {
    heading: {
      ...Markdoc.nodes.heading,
      validate: (node: Node) =>
        node.attributes.level === 1
          ? invalid(
              'The page title is the only level 1 heading. Start headings with ##.',
            )
          : [],
    },
    link: {
      ...Markdoc.nodes.link,
      attributes: { ...Markdoc.nodes.link.attributes, href: link },
    },
    image: {
      ...Markdoc.nodes.image,
      attributes: {
        ...Markdoc.nodes.image.attributes,
        src: fileUrl,
        alt: checked(
          (value) => value.trim() !== '',
          'Describe the image between the square brackets.',
        ),
      },
    },
  },
}
