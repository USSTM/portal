import { URL } from 'node:url'

/**
 * The website's two settings, checked when it starts. In development they
 * default to the local Portal and website.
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
  }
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
