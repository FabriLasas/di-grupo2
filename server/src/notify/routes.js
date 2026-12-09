import { Router } from 'express'
import { z } from 'zod'
import { HttpError, validate } from '../lib/errors.js'
import { requireAuth } from '../auth/middleware.js'
import { isPushEndpoint } from './push.js'

const MAX_PER_USER = 5
const subscribeSchema = z.object({
  endpoint: z.string().max(1000),
  keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
})
const unsubscribeSchema = z.object({ endpoint: z.string().max(1000) })

/** /api/push: el cliente acepta (o deja de) recibir avisos de sus pedidos en este navegador. */
export function pushRoutes(deps) {
  const { prisma } = deps
  const r = Router()

  /** Clave pública VAPID para suscribirse; null = los avisos al celular no están configurados. */
  r.get('/config', (_req, res) => res.json({ publicKey: deps.pusher?.publicKey ?? null }))

  r.post('/subscribe', requireAuth(deps), deps.limits.account, validate(subscribeSchema), async (req, res) => {
    if (!deps.pusher) throw new HttpError(503, 'push_no_configurado', 'Los avisos al celular no están disponibles.')
    if (req.user.rol !== 'cliente') throw new HttpError(403, 'sin_permiso', 'Los avisos son para clientes.')
    const { endpoint, keys } = req.body
    if (!isPushEndpoint(endpoint)) throw new HttpError(400, 'endpoint_invalido', 'Este navegador no es compatible con los avisos.')
    // El mismo celular puede pasar a otra cuenta: la suscripción queda con la última que la registró.
    await prisma.pushSubscription.upsert({
      where: { endpoint },
      create: { endpoint, p256dh: keys.p256dh, auth: keys.auth, userId: req.user.id },
      update: { p256dh: keys.p256dh, auth: keys.auth, userId: req.user.id },
    })
    const extra = await prisma.pushSubscription.findMany({ where: { userId: req.user.id }, orderBy: { creadoEn: 'desc' }, skip: MAX_PER_USER, select: { id: true } })
    if (extra.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: extra.map((x) => x.id) } } })
    res.status(204).end()
  })

  /** Al cerrar sesión la web da de baja este navegador, así un celular compartido no sigue recibiendo avisos. */
  r.post('/unsubscribe', requireAuth(deps), validate(unsubscribeSchema), async (req, res) => {
    await prisma.pushSubscription.deleteMany({ where: { endpoint: req.body.endpoint, userId: req.user.id } })
    res.status(204).end()
  })

  return r
}
