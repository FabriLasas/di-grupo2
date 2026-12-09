import { PrismaClient } from '@prisma/client'
import { loadConfig, configProblems } from './config.js'
import { systemClock } from './lib/clock.js'
import { createServer } from './server.js'
import { createFakeGateway } from './payments/fake.js'
import { createMercadoPagoGateway } from './payments/mercadopago.js'
import { reconcilePending } from './payments/reconcile.js'
import { createGoogleVerifier } from './auth/google.js'

const config = loadConfig()
const problems = configProblems(config)
if (problems.length) {
  console.error('La API no arranca en producción con esta configuración:\n- ' + problems.join('\n- '))
  process.exit(1)
}
const prisma = new PrismaClient()
const payments = config.mpAccessToken
  ? createMercadoPagoGateway({ accessToken: config.mpAccessToken, webhookSecret: config.mpWebhookSecret })
  : createFakeGateway()
if (!config.mpAccessToken) console.warn('Sin MP_ACCESS_TOKEN: se usa un gateway de pagos simulado.')

const google = config.googleClientId ? createGoogleVerifier(config.googleClientId) : null
if (!google) console.warn('Sin GOOGLE_CLIENT_ID: el login con Google queda oculto.')

const deps = { prisma, payments, google, clock: systemClock, config }
const { httpServer, realtime } = createServer(deps)
setInterval(() => reconcilePending({ ...deps, realtime }).catch((e) => console.error('reconcile:', e)), 5 * 60000)

httpServer.listen(config.port, () => console.log(`FINO API escuchando en el puerto ${config.port}`))
