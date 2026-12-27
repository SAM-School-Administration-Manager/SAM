import { describe, expect, it } from 'vitest'
import {
  MAX_IMAGE_UPLOAD_BYTES,
  imageAltFromFileName,
  validateImageFile,
} from './imageUpload'

describe('image upload validation', () => {
  it('accepts JPG, PNG, WebP and GIF images up to 5MB', () => {
    for (const [name, type] of [
      ['photo.jpg', 'image/jpeg'],
      ['photo.png', 'image/png'],
      ['photo.webp', 'image/webp'],
      ['photo.gif', 'image/gif'],
    ]) {
      expect(validateImageFile(new File(['x'], name!, { type }))).toBeNull()
    }
    expect(validateImageFile(new File(['x'], 'scan.png', { type: '' }))).toBeNull()
  })

  it('rejects unsupported formats and files over 5MB', () => {
    expect(validateImageFile(new File(['x'], 'vector.svg', { type: 'image/svg+xml' }))).toMatch(
      /JPG, PNG, WebP and GIF/,
    )
    expect(validateImageFile(new File(['x'], 'doc.pdf', { type: 'application/pdf' }))).toMatch(
      /JPG, PNG, WebP and GIF/,
    )
    const oversized = new File([new Uint8Array(MAX_IMAGE_UPLOAD_BYTES + 1)], 'big.jpg', {
      type: 'image/jpeg',
    })
    expect(validateImageFile(oversized)).toMatch(/5MB/)
  })

  it('derives readable alt text from file names', () => {
    expect(imageAltFromFileName('science-lab_2027.jpg')).toBe('science lab 2027')
    expect(imageAltFromFileName('Assembly.png')).toBe('Assembly')
  })
})
