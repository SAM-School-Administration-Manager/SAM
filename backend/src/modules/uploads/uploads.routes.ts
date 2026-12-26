import { Router } from 'express'
import multer from 'multer'
import { AppError } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { detectImageBuffer, storage } from '../../lib/storage.js'
import { requireAuth } from '../../middleware/auth.js'
import { uploadRateLimiter } from '../../middleware/rateLimit.js'

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
})

export const uploadsRouter = Router()

uploadsRouter.post('/', requireAuth, uploadRateLimiter, upload.single('file'), async (req, res) => {
  const membership = await prisma.membership.findFirst({
    where: {
      userId: req.authUser!.id,
      role: { in: ['SCHOOL_ADMIN', 'STAFF'] },
      status: 'ACTIVE',
      school: { status: 'ACTIVE' },
    },
    select: { schoolId: true },
  })
  if (!membership) {
    throw new AppError(403, 'FORBIDDEN', 'Only school staff can upload files')
  }

  if (!req.file) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Validation failed', [
      { path: 'file', message: 'Choose an image to upload' },
    ])
  }

  const detected = detectImageBuffer(req.file.buffer)
  if (!detected) {
    throw new AppError(
      400,
      'UNSUPPORTED_FILE_TYPE',
      'Only JPG, PNG, WebP and GIF images are accepted',
    )
  }

  const stored = await storage.save({
    buffer: req.file.buffer,
    extension: detected.extension,
    mimeType: detected.mimeType,
    folder: 'site',
  })

  const origin = `${req.protocol}://${req.get('host')}`
  const url = await storage.urlFor(stored.key, origin)
  res.status(201).json({
    file: {
      url,
      key: stored.key,
      size: stored.size,
      mimeType: stored.mimeType,
    },
  })
})
