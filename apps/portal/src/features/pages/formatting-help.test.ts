import { validateContent } from '@usstm/content'
import { describe, expect, it } from 'vitest'

import { formattingExamples } from './formatting-help'

describe('formatting help', () => {
  it.each(formattingExamples)('has a valid $name example', ({ example }) => {
    expect(validateContent(example)).toEqual([])
  })
})
