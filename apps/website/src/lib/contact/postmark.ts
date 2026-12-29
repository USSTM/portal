// Writes the email for a message and sends it through Postmark.
import type { Outcome } from '../forms/submit'
import type { Message } from './fields'

const TIMEOUT_MS = 10_000

export interface Mailbox {
  token: string
  from: string
  recipients: Record<string, string>
  apiUrl: string
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`)

export function email(message: Message, { from, recipients }: Mailbox) {
  const details = [
    ['Sender', `${message.firstName} ${message.lastName}`],
    ['TMU Email', message.email],
    ['Program', message.program],
    ['Year', message.year.replace('Year ', '')],
    ['Nature of Request', message.natureOfRequest],
  ]
  return {
    From: from,
    To: recipients[message.natureOfRequest],
    ReplyTo: message.email,
    Subject: `[usstm.ca Contact Form] - ${message.subject}`,
    TextBody: [
      ...details.map(([name, value]) => `${name}: ${value}`),
      'Message:',
      '',
      message.message,
    ].join('\n'),
    HtmlBody: [
      ...details.map(
        ([name, value]) => `<strong>${name}:</strong> ${escapeHtml(value)}<br>`,
      ),
      '<strong>Message:</strong><br><br>',
      escapeHtml(message.message).replaceAll('\n', '<br>\n'),
    ].join('\n'),
  }
}

/**
 * Sends once and never retries. Only Postmark's status and error code are
 * logged: its error text can repeat addresses.
 */
export async function send(
  message: Message,
  mailbox: Mailbox,
  log: (text: string) => void,
): Promise<Outcome> {
  try {
    const response = await fetch(`${mailbox.apiUrl}/email`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Postmark-Server-Token': mailbox.token,
      },
      body: JSON.stringify(email(message, mailbox)),
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const answer = (await response.json().catch(() => null)) as {
      ErrorCode?: unknown
    } | null
    if (response.ok && answer?.ErrorCode === 0) return 'sent'
    log(
      `Postmark answered ${response.status}, error code ${Number(answer?.ErrorCode ?? NaN)}`,
    )
    return response.status >= 400 && response.status < 500
      ? 'rejected'
      : 'unconfirmed'
  } catch (error) {
    log(
      `Could not reach Postmark: ${error instanceof Error ? error.name : 'error'}`,
    )
    return 'unconfirmed'
  }
}
