import express from 'express'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import helmet from 'helmet'
import { errorHandler, notFound } from './lib/errors.js'
import { createLimiters, sameOriginOnly } from './lib/security.js'
import { createMailer } from './mail/index.js'
import { createPusher } from './notify/push.js'
import { pushRoutes } from './notify/routes.js'
import { authRoutes } from './auth/routes.js'
import { adminRoutes, staffProductRoutes } from './admin/routes.js'
import { menuRoutes } from './menu/routes.js'
import { orderRoutes } from './orders/routes.js'
import { staffOrderRoutes } from './orders/staffRoutes.js'
import { paymentRoutes, staffRefundRoutes } from './payments/routes.js'
import { storeRoutes, staffStoreRoutes } from './store/routes.js'

/**
 * @param {{prisma: import('@prisma/client').PrismaClient, payments: object, realtime: {emitOrder: Function, emitStore: Function}, clock: {now: () => Date}, config: ReturnType<import('./config.js').loadConfig>}} deps
 */
export function createApp(rawDeps) {
  const deps = {
    ...rawDeps,
    limits: rawDeps.limits ?? createLimiters(rawDeps.config),
    mailer: rawDeps.mailer ?? createMailer(rawDeps.config),
    pusher: rawDeps.pusher !== undefined ? rawDeps.pusher : createPusher(rawDeps.config),
  }
  const origins = [deps.config.webUrl, deps.config.localUrl]
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', 1)
  // Cabeceras de seguridad (HSTS, nosniff, frameguard, CSP para las respuestas de la API, etc.)
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }))
  app.use(cors({ origin: origins, credentials: true }))
  app.use(sameOriginOnly(origins))
  app.use('/api', deps.limits.api)
  app.use(express.json({ limit: '100kb' }))
  app.use(cookieParser())

  const api = express.Router()
  api.get('/health', (_req, res) => res.json({ ok: true }))
  api.use('/auth', authRoutes(deps))
  api.use('/push', pushRoutes(deps))
  api.use('/admin', adminRoutes(deps))
  api.use('/menu', menuRoutes(deps))
  api.use('/store', storeRoutes(deps))
  api.use('/orders', orderRoutes(deps))
  api.use('/staff/products', staffProductRoutes(deps))
  api.use('/staff/orders', staffRefundRoutes(deps))
  api.use('/staff/orders', staffOrderRoutes(deps))
  api.use('/payments', paymentRoutes(deps))
  api.use('/staff/store', staffStoreRoutes(deps))
  app.use('/api', api)

  app.use(notFound)
  app.use(errorHandler)
  return app
}
