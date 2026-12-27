import { apiUpload } from './api'
import type { UploadResult } from './types'

export const IMAGE_UPLOAD_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif'

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024

const ACCEPTED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const ACCEPTED_EXTENSION = /\.(jpe?g|png|webp|gif)$/i

export function validateImageFile(file: File, subject = 'Image'): string | null {
  const typeOk = ACCEPTED_MIME_TYPES.has(file.type) || (!file.type && ACCEPTED_EXTENSION.test(file.name))
  if (!typeOk) {
    return `${subject}: only JPG, PNG, WebP and GIF images are supported.`
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
    return `${subject}: file must be 5MB or smaller.`
  }
  return null
}

export async function uploadImageFile(file: File): Promise<string> {
  const formData = new FormData()
  formData.append('file', file)
  const result = await apiUpload<UploadResult>('/uploads', formData)
  return result.file.url
}

export function imageAltFromFileName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim()
  return base.slice(0, 160) || 'School photo'
}
