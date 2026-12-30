// A fake Postmark, and a browser posting the contact form. No real email, and
// no real addresses.
import { createServer, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'

import { CONTACT_TOPICS } from '../settings.mjs'
import { ORIGIN, type startWebsite } from './servers'

export const TOKEN = 'test-postmark-token'

export const RECIPIENTS = Object.fromEntries(
  CONTACT_TOPICS.map(([topic]) => [
    topic,
    `${topic.toLowerCase().replaceAll(' ', '-')}@example.com`,
  ]),
)

export const mailEnv = (postmarkUrl: string) => ({
  POSTMARK_SERVER_TOKEN: TOKEN,
  CONTACT_FROM_EMAIL: 'website@example.com',
  CONTACT_RECIPIENTS: JSON.stringify(RECIPIENTS),
  CONTACT_PUBLIC_EMAIL: 'hello@example.com',
  POSTMARK_TEST_API_URL: postmarkUrl,
})

export const FIELDS = {
  firstName: 'Zoë',
  lastName: "O'Brien-Nguyễn",
  email: 'zoe.obrien@torontomu.ca',
  program: 'Computer Science',
  year: 'Year 2',
  natureOfRequest: 'General Inquiry',
  subject: 'Locker question',
  message: 'Can I have a locker next term?',
}

export async function startPostmark() {
  const sent: Array<{
    headers: IncomingHttpHeaders
    path: string
    body: Record<string, string>
  }> = []
  const postmark = {
    sent,
    mode: 'ok' as 'ok' | 'rejected' | 'broken' | 'silent' | 'odd',
    url: '',
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
  const server = createServer((request, response) => {
    let text = ''
    request.on('data', (chunk) => (text += chunk))
    request.on('end', () => {
      sent.push({
        headers: request.headers,
        path: `${request.method} ${request.url}`,
        body: JSON.parse(text),
      })
      const answer = (status: number, body: string) => {
        response.writeHead(status, { 'Content-Type': 'application/json' })
        response.end(body)
      }
      if (postmark.mode === 'silent') return
      if (postmark.mode === 'odd') return answer(200, '<html>Oops</html>')
      if (postmark.mode === 'broken')
        return answer(500, '{"ErrorCode":1,"Message":"Broken"}')
      if (postmark.mode === 'rejected')
        // Like Postmark, this repeats an address in its message.
        return answer(
          422,
          JSON.stringify({
            ErrorCode: 406,
            Message: `Inactive recipient: ${sent.at(-1)!.body.To}`,
          }),
        )
      answer(200, '{"ErrorCode":0,"Message":"OK","MessageID":"1"}')
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  postmark.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  return postmark
}

type Website = Awaited<ReturnType<typeof startWebsite>>

/** Headers a browser sends with a form on this website. */
export const BROWSER = {
  Origin: ORIGIN,
  'Sec-Fetch-Site': 'same-origin',
  'Content-Type': 'application/x-www-form-urlencoded',
}

export function post(
  website: Website,
  fields: Record<string, string> | string,
  headers: Record<string, string> = {},
  path = '/contact',
) {
  return website.send(path, {
    method: 'POST',
    headers: { ...BROWSER, ...headers },
    body:
      typeof fields === 'string'
        ? fields
        : new URLSearchParams(fields).toString(),
  })
}
