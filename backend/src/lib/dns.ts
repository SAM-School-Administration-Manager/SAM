import { lookup, resolve4, resolveCname } from 'node:dns/promises'

export async function lookupCname(hostname: string): Promise<string[]> {
  return resolveCname(hostname)
}

export async function lookupA(hostname: string): Promise<string[]> {
  return resolve4(hostname)
}

/** Resolves IPv4 addresses through the OS resolver (includes /etc/hosts). Used in local dev only. */
export async function lookupSystemA(hostname: string): Promise<string[]> {
  const entries = await lookup(hostname, { all: true, family: 4 })
  return entries.map((entry) => entry.address)
}
