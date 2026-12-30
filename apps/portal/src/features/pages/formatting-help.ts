/** Shown in the Page editor. A test checks that every example is valid. */
export const formattingExamples = [
  {
    name: 'Headings, links, and lists',
    note: 'Start headings with ##. The page title is the level 1 heading.',
    example:
      '## Conference funding\n\nRead the [policy](/funding) or jump to [deadlines](#deadlines).\n\n- One\n- Two\n\n## Deadlines',
  },
  {
    name: 'Button',
    note: 'A link that looks like a button.',
    example: '{% button label="Apply now" href="https://example.com/apply" /%}',
  },
  {
    name: 'Image',
    note: 'The alt text describes the image. For one that is only decoration, write decorative=true instead. The caption is optional.',
    example:
      '{% image src="/images/lounge.webp" alt="Students in the science lounge" caption="The lounge" /%}',
  },
  {
    name: 'File',
    note: 'A download link.',
    example:
      '{% file href="/assets/booklet.pdf" label="Housing booklet (PDF)" /%}',
  },
  {
    name: 'Callout',
    note: 'The kind is note, warning, or important.',
    example:
      '{% callout kind="warning" %}\nThe lounge is closed this week.\n{% /callout %}',
  },
  {
    name: 'Question',
    note: 'A question that opens to show its answer.',
    example:
      '{% question title="Can I apply for funding?" %}\nYes. Read [how funding works](/funding).\n{% /question %}',
  },
  {
    name: 'Embed',
    note: 'YouTube (/embed/ links), Google Docs, Calendar, or Drive only.',
    example:
      '{% embed src="https://www.youtube-nocookie.com/embed/VIDEO_ID" title="Orientation video" /%}',
  },
  {
    name: 'Live lists and forms',
    note: 'Each shows current information from the website.',
    example:
      '{% events /%}\n\n{% clubs /%}\n\n{% board /%}\n\n{% contact-form /%}',
  },
]
