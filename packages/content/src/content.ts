import Markdoc from '@markdoc/markdoc'
import type { Node, RenderableTreeNode, ValidateError } from '@markdoc/markdoc'

import { markdocConfig } from './config'

export const BODY_MAX_LENGTH = 100_000
/** Keeps a pathological body from making the parser do quadratic work. */
const MAX_TAGS = 1000
const MAX_TAG_DEPTH = 10
const MAX_ERRORS = 50

export interface ContentError {
  /** 1-based line in the source. */
  line: number
  message: string
}

type Tokenizer = InstanceType<typeof Markdoc.Tokenizer>
type Token = ReturnType<Tokenizer['tokenize']>[number]

const tokenizer = new Markdoc.Tokenizer()
// markdown-it would leave `[a](javascript:…)` as plain text and re-encode other
// destinations. Keep every link as written so that validation sees and rejects
// it. Markdoc does not expose these options.
const { parser } = tokenizer as unknown as {
  parser: {
    validateLink: (url: string) => boolean
    normalizeLink: (url: string) => string
  }
}
parser.validateLink = () => true
parser.normalizeLink = (url) => url

/** Gives the tokens inside a block their own line numbers. */
function numberLines(tokens: Array<Token>) {
  for (const token of tokens) {
    if (token.type !== 'inline' || !token.map || !token.children) continue
    let line = token.map[0]
    for (const child of token.children) {
      if ((child.nesting ?? 0) >= 0) child.map = [line, line + 1]
      if (child.type === 'softbreak' || child.type === 'hardbreak') line += 1
    }
  }
}

function isDynamic(value: unknown): boolean {
  if (Markdoc.Ast.isAst(value)) return true
  return typeof value === 'object' && value !== null
    ? Object.values(value).some(isDynamic)
    : false
}

/** Syntax that is not allowed at all, checked before Markdoc can act on it. */
function checkTokens(tokens: Array<Token>) {
  const errors: Array<ContentError> = []
  let depth = 0

  function visit(token: Token) {
    const fail = (message: string) =>
      errors.push({ line: (token.map?.[0] ?? 0) + 1, message })
    const meta = token.meta as
      | {
          tag?: string
          attributes?: Array<{ type: string; name: string; value: unknown }>
          variable?: unknown
        }
      | null
      | undefined

    if (token.type === 'frontmatter') fail('Front matter is not supported.')
    else if (token.type === 'variable' || meta?.variable !== undefined)
      fail('Variables and functions are not supported.')
    else if (
      token.type === 'annotation' ||
      (token.type === 'fence' && meta !== null && meta !== undefined)
    )
      fail('Annotations such as {% #name %} are not supported.')
    else if (meta?.tag !== undefined) {
      const tag = meta.tag
      if (!Object.hasOwn(markdocConfig.tags ?? {}, tag))
        fail(`Unknown tag: {% ${tag} %}.`)
      for (const attribute of meta.attributes ?? []) {
        if (
          attribute.type !== 'attribute' ||
          attribute.name === 'id' ||
          attribute.name === 'class'
        )
          fail(`{% ${tag} %}: ids and classes are not supported.`)
        if (isDynamic(attribute.value))
          fail('Variables and functions are not supported.')
      }
      depth += token.nesting ?? 0
      if (depth > MAX_TAG_DEPTH) fail('Tags are nested too deeply.')
    }

    // Code blocks are shown as written, so tags inside them are just text.
    if (token.type === 'fence') token.children = null
    else token.children?.forEach(visit)
  }

  tokens.forEach(visit)
  return errors
}

function describe({ error, lines }: ValidateError, tag: string | undefined) {
  const line = (lines[0] ?? 0) + 1
  if (error.id === 'tag-placement-invalid')
    return { line, message: `Put {% ${tag} %} on its own line.` }
  if (error.id === 'parse-error')
    return { line, message: `Invalid tag syntax. ${error.message}` }
  return {
    line,
    message: tag ? `{% ${tag} %}: ${error.message}` : error.message,
  }
}

function analyze(
  source: string,
): { errors: Array<ContentError> } | { errors: []; document: Node } {
  const fail = (message: string, line = 1) => ({
    errors: [{ line, message }],
  })
  if ([...source].length > BODY_MAX_LENGTH)
    return fail(
      `The body can be at most ${BODY_MAX_LENGTH.toLocaleString('en-CA')} characters.`,
    )
  const nul = source.indexOf('\0')
  if (nul >= 0)
    return fail(
      'Remove the invisible null character.',
      source.slice(0, nul).split('\n').length,
    )
  if (source.split('{%').length - 1 > MAX_TAGS)
    return fail(`A page can use at most ${MAX_TAGS} tags.`)

  const tokens = tokenizer.tokenize(source)
  numberLines(tokens)
  const forbidden = checkTokens(tokens)
  if (forbidden.length) return { errors: tidy(forbidden) }

  const document = Markdoc.parse(tokens)
  // An error carries its node's location object, which names the tag.
  const tags = new Map<unknown, string>()
  for (const node of document.walk())
    if (node.type === 'tag' && node.tag) tags.set(node.location, node.tag)
  const errors = Markdoc.validate(document, markdocConfig)
    .filter(({ error }) => ['error', 'critical'].includes(error.level))
    .map((found) => describe(found, tags.get(found.location)))
  return errors.length ? { errors: tidy(errors) } : { errors: [], document }
}

/** Ordered by line, without repeats. */
function tidy(errors: Array<ContentError>) {
  const unique = new Map(
    errors.map((error) => [`${error.line}:${error.message}`, error]),
  )
  return [...unique.values()]
    .sort((a, b) => a.line - b.line)
    .slice(0, MAX_ERRORS)
}

/** Every reason the body cannot be saved. Empty when it is valid. */
export function validateContent(source: string): Array<ContentError> {
  return analyze(source).errors
}

/** `## Conference funding` can be linked to as `#conference-funding`. */
function addHeadingIds(document: Node) {
  const used = new Set<string>()
  for (const node of document.walk()) {
    if (node.type !== 'heading') continue
    let words = ''
    for (const child of node.walk())
      if (child.type === 'text' || child.type === 'code')
        words += child.attributes.content
    const base =
      words
        .toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '') || 'section'
    let id = base
    for (let count = 2; used.has(id); count += 1) id = `${base}-${count}`
    used.add(id)
    node.attributes.id = id
  }
}

/**
 * Markdoc's renderable tree for a valid body. Custom tags render as `Button`,
 * `Image`, `File`, `Callout`, `Embed`, `Question`, `Events`, `Clubs`, `Board`,
 * and `ContactForm`. Raw HTML stays text. Throws if the body is not valid.
 */
export function renderContent(source: string): RenderableTreeNode {
  const result = analyze(source)
  if (!('document' in result))
    throw new Error(
      `Invalid Page content, line ${result.errors[0].line}: ${result.errors[0].message}`,
    )
  addHeadingIds(result.document)
  return Markdoc.transform(result.document, markdocConfig)
}
