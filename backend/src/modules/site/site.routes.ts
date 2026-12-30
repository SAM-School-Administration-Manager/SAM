import { Router } from 'express'
import { requireAuth, requireMembership, requireModule, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import {
  createSiteBlockSchema,
  createSitePageSchema,
  reorderSiteBlocksSchema,
  updateSiteBlockSchema,
  updateSitePageSchema,
} from './site.schemas.js'
import * as siteService from './site.service.js'

export const siteRouter = Router({ mergeParams: true })

siteRouter.use(
  requireAuth,
  requireMembership(),
  requireModule('website'),
  requireRole('SCHOOL_ADMIN'),
)

siteRouter.get('/export', async (req, res) => {
  const { payload, fileName } = await siteService.exportSiteContent(
    req.membership!.schoolId,
    req.authUser!.id,
  )
  res.setHeader('Content-Type', 'application/json')
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
  res.status(200).send(JSON.stringify(payload, null, 2))
})

siteRouter.get('/pages', async (req, res) => {
  const result = await siteService.listSitePages(req.membership!.schoolId)
  res.status(200).json(result)
})

siteRouter.post('/pages', validateBody(createSitePageSchema), async (req, res) => {
  const page = await siteService.createSitePage(
    req.membership!.schoolId,
    req.authUser!.id,
    req.body,
  )
  res.status(201).json(page)
})

siteRouter.get('/pages/:pageId', async (req, res) => {
  const result = await siteService.getSitePage(
    req.membership!.schoolId,
    String(req.params.pageId),
  )
  res.status(200).json(result)
})

siteRouter.patch('/pages/:pageId', validateBody(updateSitePageSchema), async (req, res) => {
  const page = await siteService.updateSitePage(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.pageId),
    req.body,
  )
  res.status(200).json(page)
})

siteRouter.delete('/pages/:pageId', async (req, res) => {
  await siteService.deleteSitePage(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.pageId),
  )
  res.status(204).end()
})

siteRouter.post(
  '/pages/:pageId/blocks',
  validateBody(createSiteBlockSchema),
  async (req, res) => {
    const block = await siteService.createSiteBlock(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.pageId),
      req.body,
    )
    res.status(201).json(block)
  },
)

siteRouter.post(
  '/pages/:pageId/reorder',
  validateBody(reorderSiteBlocksSchema),
  async (req, res) => {
    const result = await siteService.reorderSiteBlocks(
      req.membership!.schoolId,
      req.authUser!.id,
      String(req.params.pageId),
      req.body,
    )
    res.status(200).json(result)
  },
)

siteRouter.patch('/blocks/:blockId', validateBody(updateSiteBlockSchema), async (req, res) => {
  const block = await siteService.updateSiteBlock(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.blockId),
    req.body,
  )
  res.status(200).json(block)
})

siteRouter.delete('/blocks/:blockId', async (req, res) => {
  await siteService.deleteSiteBlock(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.blockId),
  )
  res.status(204).end()
})

siteRouter.post('/blocks/:blockId/duplicate', async (req, res) => {
  const block = await siteService.duplicateSiteBlock(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.blockId),
  )
  res.status(201).json(block)
})
