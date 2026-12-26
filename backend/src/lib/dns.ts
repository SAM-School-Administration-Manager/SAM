import { resolve4, resolveCname } from 'node:dns/promises'

export async function lookupCname(hostname: string): Promise<string[]> {
  return resolveCname(hostname)
}

export async function lookupA(hostname: string): Promise<string[]> {
  return resolve4(hostname)
}
