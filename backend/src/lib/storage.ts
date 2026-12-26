import crypto from 'node:crypto'
import { mkdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3'
import { getSignedUrl } from '@aws-sdk/s3-request-presigner'
import { env } from '../config/env.js'

export type SaveFileInput = {
  buffer: Buffer
  extension: string
  mimeType: string
  folder?: string
}

export type StoredFile = {
  key: string
  size: number
  mimeType: string
}

export interface StorageAdapter {
  save(input: SaveFileInput): Promise<StoredFile>
  remove(key: string): Promise<void>
  urlFor(key: string, reqOrigin?: string): Promise<string>
}

export type S3StorageConfig = {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
  forcePathStyle: boolean
  publicBaseUrl: string
  signedUrlTtlSeconds: number
}

export const IMAGE_MIME_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
}

export function uploadsRootDir(): string {
  return path.resolve(process.cwd(), env.UPLOAD_DIR)
}

function safeFolder(folder?: string): string {
  if (!folder) return ''
  return folder
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.replace(/[^a-zA-Z0-9_-]/g, ''))
    .filter(Boolean)
    .join('/')
}

function resolveKeyPath(key: string): string {
  const root = uploadsRootDir()
  const target = path.resolve(root, key)
  if (target !== root && !target.startsWith(`${root}${path.sep}`)) {
    throw new Error('Invalid storage key')
  }
  return target
}

class LocalStorageAdapter implements StorageAdapter {
  async save(input: SaveFileInput): Promise<StoredFile> {
    const folder = safeFolder(input.folder)
    const fileName = `${crypto.randomUUID()}${input.extension}`
    const key = folder ? `${folder}/${fileName}` : fileName
    const target = resolveKeyPath(key)
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, input.buffer)
    return { key, size: input.buffer.length, mimeType: input.mimeType }
  }

  async remove(key: string): Promise<void> {
    try {
      await unlink(resolveKeyPath(key))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
      throw error
    }
  }

  async urlFor(key: string, reqOrigin?: string): Promise<string> {
    const origin = (reqOrigin ?? '').replace(/\/+$/, '')
    return origin ? `${origin}/uploads/${key}` : `/uploads/${key}`
  }
}

class S3StorageAdapter implements StorageAdapter {
  private readonly client: S3Client
  private readonly config: S3StorageConfig

  constructor(config: S3StorageConfig) {
    this.config = config
    this.client = new S3Client({
      region: config.region,
      ...(config.endpoint ? { endpoint: config.endpoint } : {}),
      forcePathStyle: config.forcePathStyle,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    })
  }

  async save(input: SaveFileInput): Promise<StoredFile> {
    const folder = safeFolder(input.folder)
    const fileName = `${crypto.randomUUID()}${input.extension}`
    const key = folder ? `${folder}/${fileName}` : fileName
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
        Body: input.buffer,
        ContentType: input.mimeType,
      }),
    )
    return { key, size: input.buffer.length, mimeType: input.mimeType }
  }

  async remove(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.config.bucket,
        Key: key,
      }),
    )
  }

  async urlFor(key: string): Promise<string> {
    if (this.config.publicBaseUrl) {
      return `${this.config.publicBaseUrl.replace(/\/+$/, '')}/${key}`
    }
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.config.bucket, Key: key }),
      { expiresIn: this.config.signedUrlTtlSeconds },
    )
  }
}

function resolveS3Config(overrides: Partial<S3StorageConfig> = {}): S3StorageConfig {
  const resolved: S3StorageConfig = {
    endpoint: overrides.endpoint ?? env.S3_ENDPOINT,
    region: overrides.region ?? env.S3_REGION,
    bucket: overrides.bucket ?? env.S3_BUCKET,
    accessKeyId: overrides.accessKeyId ?? env.S3_ACCESS_KEY_ID,
    secretAccessKey: overrides.secretAccessKey ?? env.S3_SECRET_ACCESS_KEY,
    forcePathStyle: overrides.forcePathStyle ?? env.S3_FORCE_PATH_STYLE,
    publicBaseUrl: overrides.publicBaseUrl ?? env.S3_PUBLIC_BASE_URL,
    signedUrlTtlSeconds: overrides.signedUrlTtlSeconds ?? env.S3_SIGNED_URL_TTL_SECONDS,
  }
  const missing: string[] = []
  if (!resolved.region) missing.push('S3_REGION')
  if (!resolved.bucket) missing.push('S3_BUCKET')
  if (!resolved.accessKeyId) missing.push('S3_ACCESS_KEY_ID')
  if (!resolved.secretAccessKey) missing.push('S3_SECRET_ACCESS_KEY')
  if (missing.length > 0) {
    throw new Error(`S3 storage driver is missing required configuration: ${missing.join(', ')}`)
  }
  return resolved
}

export function createStorageAdapter(
  driver: string = env.STORAGE_DRIVER,
  config: Partial<S3StorageConfig> = {},
): StorageAdapter {
  if (driver === 'local') return new LocalStorageAdapter()
  if (driver === 's3') return new S3StorageAdapter(resolveS3Config(config))
  throw new Error(`Unsupported storage driver: ${driver}`)
}

export const storage: StorageAdapter = createStorageAdapter(env.STORAGE_DRIVER)

export type DetectedImage = { mimeType: string; extension: string }

export function detectImageBuffer(buffer: Buffer): DetectedImage | null {
  if (buffer.length < 12) return null

  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: '.png' }
  }

  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: '.jpg' }
  }

  const header6 = buffer.subarray(0, 6).toString('ascii')
  if (header6 === 'GIF87a' || header6 === 'GIF89a') {
    return { mimeType: 'image/gif', extension: '.gif' }
  }

  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', extension: '.webp' }
  }

  return null
}
