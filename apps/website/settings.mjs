import { BlockList, isIP } from 'node:net'
import { URL } from 'node:url'

/**
 * The contact form's topics, as `[value, label]`, in the order shown. Each value
 * needs a recipient in `CONTACT_RECIPIENTS`. They are here, and not in `src`,
 * because `server.mjs` checks them before the built website loads.
 */
export const CONTACT_TOPICS = /** @type {const} */ ([
  ['Finance Request', 'Finance Inquiry/Feedback'],
  ['Locker Request', 'Locker Request/Maintenance'],
  ['Website Request', 'Website Suggestion/Feedback'],
  ['Merchandise Request', 'USSTM Merch Inquiry/Feedback'],
  ['Science Lounge Booking', 'Request to Book the Science Lounge'],
  ['Events Request', 'Event Inquiry/Feedback'],
  ['Academics Request', 'Academic Inquiry/Feedback'],
  ['Equity Request', 'Equity Inquiry/Feedback'],
  ['General Inquiry', 'Any Other Inquiries'],
])

/**
 * The Google Apps Script web app that receives the academic feedback form. It
 * is the old website's, so it is already public.
 */
const FEEDBACK_SCRIPT_URL =
  'https://script.google.com/macros/s/AKfycbzW5VEPq6ZtTdjLT_-l4dIrHblh5mjrY2-SG4shyiBO5NtLlGBgbC1tQ7DifjryxdWyxA/exec'

/** Where `pnpm dev` listens for previews. The Portal assumes it too. */
const DEV_PREVIEW_PORT = '4331'

const MAIL_SETTINGS = [
  'POSTMARK_SERVER_TOKEN',
  'CONTACT_FROM_EMAIL',
  'CONTACT_RECIPIENTS',
]

/**
 * The website's settings, checked when it starts. In development the two
 * addresses default to the local Portal and website, and without a Postmark
 * token no email is sent.
 *
 * @param {Record<string, string | undefined>} env
 * @param {{ dev?: boolean }} [options]
 */
export function readSettings(env, { dev = false } = {}) {
  return {
    portalApiUrl: readOrigin(
      env,
      'PORTAL_API_URL',
      dev ? `http://localhost:${env.PORTAL_PORT || 3000}` : undefined,
    ),
    websiteOrigin: readOrigin(
      env,
      'WEBSITE_ORIGIN',
      dev ? 'http://localhost:4321' : undefined,
    ),
    /** The public address visitors are given when the form cannot help. */
    contactEmail: env.CONTACT_PUBLIC_EMAIL
      ? readEmail('CONTACT_PUBLIC_EMAIL', env.CONTACT_PUBLIC_EMAIL)
      : 'info@usstm.ca',
    /** The internal port for previews. `null` turns them off. */
    previewPort: readPort(env, dev ? DEV_PREVIEW_PORT : undefined),
    trustedProxies: readProxies(env.TRUSTED_PROXIES),
    mail: readMail(env, dev),
    feedback: readFeedback(env, dev),
  }
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {string} [fallback]
 */
function readPort(env, fallback) {
  const value = env.PREVIEW_PORT || fallback
  if (!value) return null
  const port = Number(value)
  if (!/^[0-9]+$/.test(value) || port < 1 || port > 65535)
    throw new Error('PREVIEW_PORT must be a port number')
  if (value === env.PORT)
    throw new Error('PREVIEW_PORT must not be the public PORT')
  return port
}

/**
 * Where academic feedback goes. In development nothing is sent, unless tests
 * or a developer point it at a fake on this machine.
 *
 * @param {Record<string, string | undefined>} env
 * @param {boolean} dev
 */
function readFeedback(env, dev) {
  const fake = readTestUrl(env, 'FEEDBACK_TEST_SCRIPT_URL')
  if (fake)
    return {
      dryRun: false,
      url: fake + new URL(FEEDBACK_SCRIPT_URL).pathname,
    }
  return { dryRun: dev, url: FEEDBACK_SCRIPT_URL }
}

/**
 * `null` means the contact form is unavailable. `{ dryRun: true }`, only in
 * development, means messages are accepted and thrown away.
 *
 * @param {Record<string, string | undefined>} env
 * @param {boolean} dev
 */
function readMail(env, dev) {
  const from = env.CONTACT_FROM_EMAIL
    ? readEmail('CONTACT_FROM_EMAIL', env.CONTACT_FROM_EMAIL)
    : undefined
  const recipients = env.CONTACT_RECIPIENTS
    ? readRecipients(env.CONTACT_RECIPIENTS)
    : undefined
  const apiUrl =
    readTestUrl(env, 'POSTMARK_TEST_API_URL') ?? 'https://api.postmarkapp.com'
  const token = env.POSTMARK_SERVER_TOKEN
  if (dev && !token) return { dryRun: /** @type {const} */ (true) }

  const missing = MAIL_SETTINGS.filter((name) => !env[name])
  if (missing.length === MAIL_SETTINGS.length) return null
  if (!token || !from || !recipients)
    throw new Error(
      `The contact form needs ${MAIL_SETTINGS.join(', ')}, or none of them. Missing: ${missing.join(', ')}`,
    )
  return {
    dryRun: /** @type {const} */ (false),
    token,
    from,
    recipients,
    apiUrl,
  }
}

/**
 * A fake service for tests. It may only be on this machine, so that the token
 * and what visitors wrote cannot be sent to another server.
 *
 * @param {Record<string, string | undefined>} env
 * @param {string} name
 */
function readTestUrl(env, name) {
  const value = env[name]
  if (!value) return
  const url = URL.parse(value)
  if (
    url?.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    url.href !== `${url.origin}/`
  )
    throw new Error(
      `${name} is only for tests, and must be an http:// address on this machine`,
    )
  return url.origin
}

/**
 * @param {string} name
 * @param {unknown} value
 */
function readEmail(name, value) {
  if (
    typeof value !== 'string' ||
    !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(value)
  )
    throw new Error(`${name} must be one email address`)
  return value
}

/**
 * A JSON object with one address for every topic. Errors never repeat the
 * value, which holds people's addresses.
 *
 * @param {string} value
 * @returns {Record<string, string>}
 */
function readRecipients(value) {
  let parsed
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error('CONTACT_RECIPIENTS must be a JSON object')
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
    throw new Error('CONTACT_RECIPIENTS must be a JSON object')
  const topics = CONTACT_TOPICS.map(([topic]) => /** @type {string} */ (topic))
  const unknown = Object.keys(parsed).filter((key) => !topics.includes(key))
  if (unknown.length)
    throw new Error(
      `CONTACT_RECIPIENTS has unknown topics: ${unknown.join(', ')}`,
    )
  return Object.fromEntries(
    topics.map((topic) => [
      topic,
      readEmail(`CONTACT_RECIPIENTS "${topic}"`, parsed[topic]),
    ]),
  )
}

/**
 * The proxies whose `X-Forwarded-For` is believed: addresses or ranges such as
 * `172.18.0.0/16`, separated by commas.
 *
 * @param {string | undefined} value
 */
function readProxies(value) {
  const proxies = new BlockList()
  for (const entry of (value ?? '').split(',')) {
    if (!entry.trim()) continue
    const [address, prefix, ...rest] = entry.trim().split('/')
    const version = isIP(address)
    const bits = version === 4 ? 32 : 128
    const size = prefix === undefined ? bits : Number(prefix)
    // A prefix of 0 would believe anyone.
    if (
      !version ||
      rest.length ||
      prefix === '' ||
      !Number.isInteger(size) ||
      size < 1 ||
      size > bits
    )
      throw new Error(
        'TRUSTED_PROXIES must be addresses or ranges such as 172.18.0.0/16',
      )
    proxies.addSubnet(address, size, version === 4 ? 'ipv4' : 'ipv6')
  }
  return proxies
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {string} name
 * @param {string} [fallback]
 */
function readOrigin(env, name, fallback) {
  const value = env[name] || fallback
  if (!value) throw new Error(`${name} is required`)
  const url = URL.parse(value)
  if (
    !url ||
    !['http:', 'https:'].includes(url.protocol) ||
    // Only a scheme, host, and port: no path, query, or credentials.
    url.href !== `${url.origin}/`
  )
    throw new Error(`${name} must be an address such as https://example.com`)
  return url.origin
}
