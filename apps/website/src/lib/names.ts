// How names are cut down to fit on a pennant.
const graphemes = new Intl.Segmenter('en-CA')

const split = (text: string) =>
  Array.from(graphemes.segment(text), ({ segment }) => segment)

/** The first letter or digit of a word, with any accent that belongs to it. */
const initial = (word: string) =>
  split(word).find((part) => /^[\p{L}\p{N}]/u.test(part))

/**
 * A person's initials: from the first and last of their names, or one letter
 * if they have one name. A note in brackets, such as pronouns, is not a name.
 */
export function initials(name: string) {
  const words = name.replace(/\([^)]*\)/g, ' ').split(/\s+/)
  const letters = words.map(initial).filter((letter) => letter !== undefined)
  const chosen =
    letters.length > 1 ? [letters[0], letters.at(-1)] : letters.slice(0, 1)
  return (chosen.join('') || (split(name.trim())[0] ?? '')).toLocaleUpperCase(
    'en-CA',
  )
}

const fits = (text: string) =>
  text.length <= 14 && text.split(/\s+/).every((word) => word.length <= 9)

/**
 * What stands on a Club's pennant when it has no logo: the shorter of its
 * names, or its initials if even that is too long.
 */
export function pennantText(shortName: string, fullName: string) {
  const name = [shortName, fullName].sort((a, b) => a.length - b.length)[0]
  if (fits(name)) return name
  const letters = name.split(/[\s/-]+/).map(initial)
  return letters.join('').slice(0, 5).toLocaleUpperCase('en-CA')
}
