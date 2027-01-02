import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { env } from '../config/env.js'

const VERSION = 'v1'
const IV_BYTES = 12
const AUTH_TAG_BYTES = 16

function key(): Buffer {
  const secret = env.REMITA_CREDENTIALS_KEY || env.JWT_ACCESS_SECRET
  return createHash('sha256').update(secret).digest()
}

/** AES-256-GCM encrypts a JSON-serialisable value into a versioned string. */
export function encryptSecretBox(value: unknown): string {
  const iv = randomBytes(IV_BYTES)
  const cipher = createCipheriv('aes-256-gcm', key(), iv, { authTagLength: AUTH_TAG_BYTES })
  const plaintext = Buffer.from(JSON.stringify(value), 'utf8')
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()])
  const tag = cipher.getAuthTag()
  return [
    VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.')
}

export function decryptSecretBox<T>(payload: string): T {
  const parts = payload.split('.')
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error('Unsupported secret box payload')
  }
  const iv = Buffer.from(parts[1]!, 'base64url')
  const tag = Buffer.from(parts[2]!, 'base64url')
  const encrypted = Buffer.from(parts[3]!, 'base64url')
  if (iv.length !== IV_BYTES || tag.length !== AUTH_TAG_BYTES) {
    throw new Error('Invalid secret box payload')
  }
  const decipher = createDecipheriv('aes-256-gcm', key(), iv, { authTagLength: AUTH_TAG_BYTES })
  decipher.setAuthTag(tag)
  const plaintext = Buffer.concat([decipher.update(encrypted), decipher.final()])
  return JSON.parse(plaintext.toString('utf8')) as T
}
