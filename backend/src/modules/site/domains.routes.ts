import { Router } from 'express'
import { requireAuth, requireMembership, requireModule, requireRole } from '../../middleware/auth.js'
import { validateBody } from '../../middleware/validate.js'
import { addDomainSchema } from './site.schemas.js'
import * as domainsService from './domains.service.js'

export const domainsRouter = Router({ mergeParams: true })

domainsRouter.use(
  requireAuth,
  requireMembership(),
  requireModule('website'),
  requireRole('SCHOOL_ADMIN'),
)

domainsRouter.get('/', async (req, res) => {
  const result = await domainsService.listDomains(req.membership!.schoolId)
  res.status(200).json(result)
})

domainsRouter.post('/', validateBody(addDomainSchema), async (req, res) => {
  const result = await domainsService.addCustomDomain(
    req.membership!.schoolId,
    req.authUser!.id,
    req.body,
  )
  res.status(201).json(result)
})

domainsRouter.post('/:domainId/verify', async (req, res) => {
  const result = await domainsService.verifyDomain(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.domainId),
  )
  res.status(200).json(result)
})

domainsRouter.delete('/:domainId', async (req, res) => {
  await domainsService.deleteDomain(
    req.membership!.schoolId,
    req.authUser!.id,
    String(req.params.domainId),
  )
  res.status(204).end()
})
