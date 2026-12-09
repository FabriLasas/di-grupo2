import { test, expect, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { prisma, resetDb, makeTestApp, agentAs, createCashOrder } from './helpers.js'
import { execFileSync } from 'node:child_process'
import { isPushEndpoint } from '../src/notify/push.js'

let app, deps, staff
beforeEach(async () => {
  await resetDb()
  ;({ app, deps } = makeTestApp())
  staff = await agentAs(app, 'staff')
})
afterAll(() => prisma.$disconnect())

const FCM = 'https://fcm.googleapis.com/fcm/send/abc123'
const KEYS = { p256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM', auth: 'tBHItJI5svbpez7KI4CCXg' }

async function verifiedClient() {
  const c = await agentAs(app, 'cliente')
  await prisma.user.update({ where: { id: c.user.id }, data: { emailVerificadoEn: new Date() } })
  return c
}

test('al aceptar, avisar listo y rechazar le llega email y notificación al cliente', async () => {
  const c = await verifiedClient()
  expect((await c.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })).status).toBe(204)

  const o = await createCashOrder(c)
  await staff.post(`/api/staff/orders/${o.id}/accept`).send({ minutos: 20 })
  await deps.settle()
  // 21:14 + 20 min
  expect(deps.pusher.sent.at(-1).payload).toEqual({ title: '¡Pedido aceptado!', body: 'Pedido #0001: pasá a retirarlo a las 21:34.', url: `/pedido/${o.id}`, tag: `pedido-${o.id}` })
  expect(deps.mailer.to(c.user.email).at(-1).subject).toBe('Tu pedido #0001 se retira a las 21:34')

  await staff.post(`/api/staff/orders/${o.id}/ready`)
  await deps.settle()
  expect(deps.pusher.sent.at(-1).payload.body).toBe('Pedido #0001: ya podés pasar a retirarlo. Total a pagar: $14.500.')
  const ready = deps.mailer.to(c.user.email).at(-1)
  expect(ready.subject).toBe('Tu pedido #0001 está listo')
  expect(ready.text).toContain(`/pedido/${o.id}`)
  expect(ready.text).toContain('Total a pagar al retirar: $14.500.')

  const o2 = await createCashOrder(c)
  await staff.post(`/api/staff/orders/${o2.id}/reject`).send({ motivo: 'sin_stock' })
  await deps.settle()
  expect(deps.pusher.sent.at(-1).payload.body).toBe('Pedido #0002: Se quedaron sin stock de uno de los productos.')
  expect(deps.mailer.to(c.user.email).at(-1).text).toContain('No se te cobró nada.')
})

test('sin email confirmado no se manda email (sí la notificación)', async () => {
  const c = await agentAs(app, 'cliente')
  await c.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })
  const before = deps.mailer.to(c.user.email).length
  const o = await createCashOrder(c)
  await staff.post(`/api/staff/orders/${o.id}/accept`).send({ minutos: 20 })
  await deps.settle()
  expect(deps.mailer.to(c.user.email)).toHaveLength(before)
  expect(deps.pusher.sent).toHaveLength(1)
})

test('entregar y otros cambios no mandan avisos', async () => {
  const c = await verifiedClient()
  await c.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })
  const o = await createCashOrder(c)
  await staff.post(`/api/staff/orders/${o.id}/accept`).send({ minutos: 20 })
  await staff.post(`/api/staff/orders/${o.id}/ready`)
  await deps.settle()
  const n = deps.pusher.sent.length
  await staff.post(`/api/staff/orders/${o.id}/deliver`).send({ cobroConfirmado: true })
  await deps.settle()
  expect(deps.pusher.sent).toHaveLength(n)
})

test('si el navegador dio de baja la suscripción (410) se borra', async () => {
  const c = await verifiedClient()
  await c.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })
  deps.pusher.fail.set(FCM, 410)
  const o = await createCashOrder(c)
  await staff.post(`/api/staff/orders/${o.id}/accept`).send({ minutos: 20 })
  await deps.settle()
  expect(await prisma.pushSubscription.count()).toBe(0)
})

test('si el email o el push fallan, el pedido igual cambia de estado', async () => {
  ;({ app, deps } = makeTestApp({ mailer: { async send() { throw new Error('SMTP caído') } } }))
  staff = await agentAs(app, 'staff')
  const c = await verifiedClient()
  await c.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })
  deps.pusher.fail.set(FCM, 500)
  const o = await createCashOrder(c)
  const r = await staff.post(`/api/staff/orders/${o.id}/accept`).send({ minutos: 20 })
  expect(r.status).toBe(200)
  await deps.settle()
  expect(await prisma.pushSubscription.count()).toBe(1) // un 500 no borra la suscripción
})

test('solo se aceptan endpoints de servicios de push reales (evita que el server le pegue a cualquier URL)', async () => {
  for (const ok of [FCM, 'https://updates.push.services.mozilla.com/wpush/v2/x', 'https://web.push.apple.com/abc', 'https://wns2-par02p.notify.windows.com/w/?token=x']) expect(isPushEndpoint(ok)).toBe(true)
  for (const bad of ['http://fcm.googleapis.com/x', 'https://localhost/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com.evil.com/x', 'https://evil.com/?fcm.googleapis.com', 'https://fcm.googleapis.com:8443/x', 'https://u:p@fcm.googleapis.com/x', 'nada']) expect(isPushEndpoint(bad)).toBe(false)

  const c = await agentAs(app, 'cliente')
  const r = await c.post('/api/push/subscribe').send({ endpoint: 'http://169.254.169.254/latest/meta-data', keys: KEYS })
  expect(r.status).toBe(400)
  expect(r.body.error.code).toBe('endpoint_invalido')
})

test('suscribirse pide sesión de cliente; el mismo celular pasa a la última cuenta y hay un máximo de 5', async () => {
  expect((await request(app).post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })).status).toBe(401)
  expect((await staff.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })).status).toBe(403)

  const a = await agentAs(app, 'cliente')
  const b = await agentAs(app, 'cliente')
  await a.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })
  await b.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })
  expect((await prisma.pushSubscription.findUnique({ where: { endpoint: FCM } })).userId).toBe(b.user.id)

  for (let i = 0; i < 7; i++) await b.post('/api/push/subscribe').send({ endpoint: `${FCM}-${i}`, keys: KEYS })
  expect(await prisma.pushSubscription.count({ where: { userId: b.user.id } })).toBe(5)
})

test('darse de baja solo borra la suscripción propia', async () => {
  const a = await agentAs(app, 'cliente')
  const b = await agentAs(app, 'cliente')
  await a.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })
  expect((await b.post('/api/push/unsubscribe').send({ endpoint: FCM })).status).toBe(204)
  expect(await prisma.pushSubscription.count()).toBe(1)
  await a.post('/api/push/unsubscribe').send({ endpoint: FCM })
  expect(await prisma.pushSubscription.count()).toBe(0)
})

test('config de push y borrar la cuenta borra sus suscripciones', async () => {
  expect((await request(app).get('/api/push/config')).body).toEqual({ publicKey: 'test-vapid-public-key' })
  const sinPush = makeTestApp({ pusher: null }).app
  expect((await request(sinPush).get('/api/push/config')).body).toEqual({ publicKey: null })

  const c = await agentAs(app, 'cliente')
  await c.post('/api/push/subscribe').send({ endpoint: FCM, keys: KEYS })
  expect((await c.delete('/api/auth/me')).status).toBe(204)
  expect(await prisma.pushSubscription.count()).toBe(0)
})

test('el módulo de push carga con Node sin el empalme de vitest (así arranca la API)', () => {
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', "const m = await import('./src/notify/push.js'); console.log(typeof m.createPusher({ vapidPublicKey: 'a', vapidPrivateKey: 'b' }).send)"], { encoding: 'utf8' })
  expect(out.trim()).toBe('function')
})
