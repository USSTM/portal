// The old feedback form, as fixture, a visitor filling it in, and a fake Apps
// Script. Nothing here goes near the real one.
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'

import fixture from './fixtures/feedback-form.json'

export { fixture }
export const PATH = '/academics/feedback-form'

export type Pairs = Array<[string, string]>

/** What a visitor types, in the order of the form's text controls. */
const TYPED: Record<string, Array<string>> = {
  Name: ['Zed Quillson'],
  'Email Address': ['zed.quillson@example.com'],
  'TMU Email': ['zed.quillson@torontomu.ca'],
  'Date of Submission': ['2026-12-28'],
  'Course Code and Name': ['CPS 109 Secretcourse'],
  'Instructor Name': ['Professor Hushhush'],
  'Describe your feedback regarding course content (feel free to elaborate on the choices above).':
    ['Secretfirst grading was late.', 'Secretsecond lectures ran over.'],
  'What is one positive aspect of the course/instructor that they should continue?':
    ['', 'Secretpositive: clear "slides" & <notes>'],
  'In what manner can USSTM best support you?': [''],
  'Is there anything else you would like to mention': [''],
}

/**
 * What a browser submits for the form filled in: every text box, even when
 * empty, and the last option of each radio group, except those left out.
 */
export function answers(
  changes: Record<string, string | Array<string>> = {},
  unanswered = [
    'Do you have additional feedback concerning course content and delivery?',
  ],
): Pairs {
  const seen: Record<string, number> = {}
  const pairs: Pairs = []
  const { controls } = fixture
  for (const [index, { name, type }] of controls.entries()) {
    const change = changes[name]
    if (type === 'radio') {
      if (controls[index + 1]?.name === name || unanswered.includes(name))
        continue
      pairs.push([name, (change as string) ?? controls[index].value!])
    } else {
      const nth = (seen[name] = (seen[name] ?? -1) + 1)
      const all =
        typeof change === 'string' ? [change] : (change ?? TYPED[name])
      pairs.push([name, all[nth] ?? ''])
    }
  }
  return pairs
}

/** Text that must never be logged. */
export const PRIVATE = [
  'Zed',
  'Quillson',
  'zed.',
  '@',
  'Secret',
  'Hushhush',
  '203.0.113',
]

export interface Received {
  method: string
  path: string
  headers: IncomingHttpHeaders
  body: Buffer
}

export type Mode =
  | 'success'
  | 'direct'
  | 'html'
  | 'result-error'
  | 'status-error'
  | 'broken'
  | 'refused'
  | 'lost-reply'
  | 'elsewhere'
  | 'temporary'
  | 'twice'
  | 'network'
  | 'silent'
  | 'silent-reply'

/** Like Apps Script: a post is answered by a redirect to the reply. */
export async function startScript() {
  const requests: Array<Received> = []
  const script = {
    requests,
    mode: 'success' as Mode,
    url: '',
    posts: () => requests.filter(({ method }) => method === 'POST'),
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
  const server = createServer((request, response) => {
    const chunks: Array<Buffer> = []
    request.on('data', (chunk) => chunks.push(chunk))
    request.on('end', () => {
      const { mode } = script
      const method = request.method!
      requests.push({
        method,
        path: request.url!,
        headers: request.headers,
        body: Buffer.concat(chunks),
      })
      const answer = (status: number, body = '', location?: string) => {
        response.writeHead(status, location ? { Location: location } : {})
        response.end(body)
      }
      const reply = `${script.url}/reply?key=one-time-secret`
      if (method === 'POST') {
        if (mode === 'network') return void request.socket.destroy()
        if (mode === 'silent') return
        if (mode === 'broken') return answer(500)
        if (mode === 'refused') return answer(403)
        if (mode === 'direct') return answer(200, '{"result":"success"}')
        if (mode === 'elsewhere')
          return answer(302, '', 'https://elsewhere.example/reply')
        if (mode === 'temporary') return answer(307, '', reply)
        return answer(302, '', reply)
      }
      if (mode === 'silent-reply') return
      if (mode === 'lost-reply') return answer(404)
      if (mode === 'twice') return answer(302, '', reply)
      if (mode === 'html') return answer(200, '<html>Secret page</html>')
      if (mode === 'result-error') return answer(200, '{"result":"error"}')
      if (mode === 'status-error') return answer(200, '{"status":"ERROR"}')
      answer(200, '{"result":"success","row":2}')
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  script.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return script
}

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&#38;': '&',
  '&quot;': '"',
  '&#34;': '"',
  '&#39;': "'",
  '&lt;': '<',
  '&#60;': '<',
  '&gt;': '>',
  '&#62;': '>',
}
export const decode = (html: string) =>
  html.replace(/&#?\w+;/g, (entity) => ENTITIES[entity] ?? entity)

/** The form's controls as rendered, in the fixture's shape, with their state. */
export function controls(html: string) {
  return [...html.matchAll(/<(input|textarea)\b([^>]*)>/g)]
    .map(([, tag, text]) => {
      const attributes = Object.fromEntries(
        [...text.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(
          ([, name, value]) => [name, decode(value ?? '')],
        ),
      )
      return { tag, ...attributes } as Record<string, string>
    })
    .filter(({ name }) => name !== 'leave_blank')
}
