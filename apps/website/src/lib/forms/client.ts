// Which visitor a request came from, for the rate limit.
import { isIP, type BlockList } from 'node:net'

const plain = (address: string) => address.replace(/^::ffff:(?=[\d.]+$)/i, '')

export function isTrusted(address: string, proxies: BlockList) {
  const version = isIP(plain(address))
  return (
    version !== 0 &&
    proxies.check(plain(address), version === 4 ? 'ipv4' : 'ipv6')
  )
}

/** One subscriber usually has a whole IPv6 /64, so that is one visitor. */
function group(address: string) {
  if (isIP(address) !== 6) return address
  const [head, tail] = new URL(`http://[${address.split('%')[0]}]`).hostname
    .slice(1, -1)
    .split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const zeros = Array<string>(8 - start.length - end.length).fill('0')
  return [...start, ...zeros, ...end].slice(0, 4).join(':') + '::/64'
}

/**
 * `peer` is the other end of the connection. Its `X-Forwarded-For` is believed
 * only if it is a trusted proxy, and then only back to the first address that
 * is not one: everything before that was written by the visitor.
 */
export function clientKey(
  peer: string,
  forwardedFor: string | null,
  proxies: BlockList,
) {
  const hops = forwardedFor?.split(',') ?? []
  let address = plain(peer)
  while (hops.length && isTrusted(address, proxies)) {
    const next = plain(hops.pop()!.trim())
    if (!isIP(next)) break
    address = next
  }
  return group(address)
}
