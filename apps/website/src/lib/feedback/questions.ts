// The academic feedback form. Its questions, wording, order, options, rules,
// and submitted names are exactly the old website's, and the Apps Script that
// receives them may depend on every one: do not tidy them, odd as some are.
// `tests/fixtures/feedback-form.json` was taken from the old page.

export const TITLE = 'Academic Feedback Form'
export const PATH = '/academics/feedback-form'
export const CONTACT = 'vp.academic@usstm.ca'

/** The last paragraph is followed by `CONTACT`. */
export const INTRO = [
  'This form is for the USSTM to gather information and experiences from students who believe their course or professor was unfair, unhelpful or if someone was mistreated by an instructor in a course.',
  'Please let us keep this professional and constructive, the purpose is to give ANONYMOUS feedback to the professor and the faculty so we can work together to improve our learning environment!',
  'Filling out this form does not mean that any issues will be solved, however we promise that we will do our best to address them.',
  'If you have any questions or concerns, please reach out to our VP Academic at',
]

interface Common {
  /** Ours, for ids and errors. It is not sent. */
  id: string
  /** What is sent. Some names are sent twice. */
  name: string
  label: string
  required: boolean
}

export interface Input extends Common {
  type: 'text' | 'email' | 'date'
  maxlength?: number
  pattern?: string
  /** Why something does not match the pattern. */
  mismatch?: string
  autocomplete?: string
  placeholder?: string
}

export interface TextArea extends Common {
  type: 'textarea'
  maxlength: number
  placeholder: string
  hint?: string
}

export interface Radios extends Common {
  type: 'radios'
  options: ReadonlyArray<string>
  /** Every other part is in bold. */
  hint?: ReadonlyArray<string>
}

export type Question = Input | TextArea | Radios

/** Questions that share the same answers. All of them are required. */
export interface Ratings {
  type: 'ratings'
  label: string
  rows: ReadonlyArray<Radios>
}

export const RATINGS = [
  'Strongly Agree',
  'Agree',
  'Neutral',
  'Disagree',
  'Strongly Disagree',
  'N/A',
]

/** A rating's name is the table's title, which may be empty, and the row. */
const ratings = (
  id: string,
  title: string,
  rows: ReadonlyArray<string>,
): Ratings => ({
  type: 'ratings',
  label: 'Please fill out the following.',
  rows: rows.map((label, index) => ({
    type: 'radios',
    id: `${id}_${index + 1}`,
    name: `${title} [${label}]`,
    label,
    required: true,
    options: RATINGS,
  })),
})

const radios = (
  id: string,
  name: string,
  options: ReadonlyArray<string>,
  extra: Partial<Radios> = {},
): Radios => ({
  type: 'radios',
  id,
  name,
  label: name,
  required: true,
  options,
  ...extra,
})

const textarea = (
  id: string,
  name: string,
  extra: Partial<TextArea> = {},
): TextArea => ({
  type: 'textarea',
  id,
  name,
  label: name,
  required: false,
  maxlength: 500,
  placeholder: 'Your answer',
  ...extra,
})

const describe = (id: string, hint: string) =>
  textarea(
    id,
    'Describe your feedback regarding course content (feel free to elaborate on the choices above).',
    { required: true, hint, placeholder: 'Please enter your feedback here' },
  )

const positive = (id: string) =>
  textarea(
    id,
    'What is one positive aspect of the course/instructor that they should continue?',
    {
      hint: 'The objective of the feedback form is to deliver both positive and constructive feedback to the professor.',
      placeholder: 'Please enter your optional response here',
    },
  )

// The old page took only A to Z, digits, and spaces, which refused real names and
// course codes. Starting with a letter or digit also keeps the spreadsheet from
// reading an answer as a formula.
export const NAME_PATTERN = " *\\p{L}[\\p{L}\\p{M} .,'’\\(\\)\\-]*"
export const COURSE_PATTERN =
  " *[\\p{L}\\p{N}][\\p{L}\\p{M}\\p{N} .,:&\\/+#'’\\(\\)\\-]*"
const NAME_MISMATCH =
  'Start with a letter, and use only letters, spaces, hyphens, apostrophes, and full stops.'

export const SECTIONS: ReadonlyArray<{
  heading: string
  questions: ReadonlyArray<Question | Ratings>
}> = [
  {
    heading: 'General Information',
    questions: [
      {
        type: 'text',
        id: 'name',
        name: 'Name',
        label: 'Full Name',
        required: true,
        maxlength: 50,
        pattern: NAME_PATTERN,
        mismatch: NAME_MISMATCH,
        autocomplete: 'name',
        placeholder: 'Your answer',
      },
      {
        type: 'email',
        id: 'email',
        name: 'Email Address',
        label: 'Email',
        required: true,
        autocomplete: 'email',
        placeholder: 'Your answer',
      },
      {
        type: 'email',
        id: 'tmu_email',
        name: 'TMU Email',
        label: 'TMU Email',
        required: true,
        pattern: '.+@torontomu\\.ca',
        mismatch:
          'Enter an address ending in @torontomu.ca, with that part in lower case.',
        autocomplete: 'email',
        placeholder: 'Your answer',
      },
      {
        type: 'date',
        id: 'date',
        name: 'Date of Submission',
        label: 'Date of Submission',
        required: true,
        pattern: '\\d{4}-\\d{2}-\\d{2}',
      },
      radios('program', 'Program', [
        'Biology',
        'Biomedical Sciences',
        'Chemistry',
        'Computer Science',
        'Financial Mathematics',
        'Mathematics and Its Applications',
        'Medical Physics',
        'Undeclared Science',
      ]),
      radios(
        'acknowledge',
        'Do you acknowledge that this form is not to complain about a bad mark, or that a course was hard. This is to address issues with unfair teaching, evaluation or treatment of students.',
        ['Yes', 'No'],
      ),
    ],
  },
  {
    heading: 'Course Information',
    questions: [
      {
        type: 'text',
        id: 'course',
        name: 'Course Code and Name',
        label: 'Course Code and Name',
        required: true,
        maxlength: 50,
        pattern: COURSE_PATTERN,
        mismatch:
          'Start with a letter or number, and use only letters, numbers, spaces, and simple punctuation.',
        autocomplete: 'none',
        placeholder: 'Your answer',
      },
      {
        type: 'text',
        id: 'instructor',
        name: 'Instructor Name',
        label: 'Instructor Name',
        required: true,
        maxlength: 50,
        pattern: NAME_PATTERN,
        mismatch: NAME_MISMATCH,
        autocomplete: 'name',
        placeholder: 'Your answer',
      },
      radios('delivery', 'How is the course delivered?', [
        'In-person',
        'Hybrid (in-person AND online)',
        'Online',
      ]),
      radios(
        'peers',
        'Does your feedback reflect the experiences of your peers?',
        [
          'Yes, my peers have the same feedback',
          'No, this feedback is only about myself',
        ],
        {
          hint: [
            'Please keep in mind that we recommend individual student feedback or feedback unique to one student be brought up by the student with the ',
            'professor',
            '.',
          ],
        },
      ),
      radios('part', 'What part of the course are you giving feedback on?', [
        'Assessments and grading',
        'Course content and delivery',
      ]),
    ],
  },
  {
    heading: 'Assessments and Grading',
    questions: [
      ratings('assessment', '', [
        'Grades were provided with useful feedback',
        'Assessments reflected course content',
        'Grades were uploaded at appropriate times',
        'Grading of the assessments were fair',
        'Appropriate amount of time was given for examinations',
        'Instructions regarding assignments were clearly communicated',
      ]),
      describe(
        'describe_assessment',
        'Please be as specific as possible as this will help  USSTM and the relevant course union address your feedback effectively.',
      ),
      positive('positive_assessment'),
      radios(
        'more',
        'Do you have additional feedback concerning course content and delivery?',
        ['Yes', 'No'],
        { required: false },
      ),
    ],
  },
  {
    heading: 'Course Content and Delivery',
    questions: [
      ratings(
        'content',
        'Instructor was available for communication (office hours)',
        [
          'Instructor was available for communication (office hours)',
          'Instructor was responsive to emails',
          'Instructor was responsive in live lectures',
          'Visible effort was put into planning and delivering the course',
          'Lectures content was delivered at appropriate times',
          'Lecture content was clear and organized',
          'Lecture content fit into the allotted time',
        ],
      ),
      describe(
        'describe_content',
        'Please be as specific as possible as this will help USSTM and the relevant course union address your feedback effectively.',
      ),
      positive('positive_content'),
      textarea('support', 'In what manner can USSTM best support you?'),
      textarea('anything', 'Is there anything else you would like to mention', {
        label: 'Is there anything else you would like to mention?',
      }),
    ],
  },
]
