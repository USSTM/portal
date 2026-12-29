/** One line of JSON. Never pass visitors' text, addresses, or secrets. */
export function log(level: 'info' | 'warn', message: string) {
  console[level](
    JSON.stringify({
      level,
      service: 'website',
      message,
      timestamp: new Date().toISOString(),
    }),
  )
}
