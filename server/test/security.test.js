import { test, expect, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { prisma, resetDb, makeTestApp, agentAs, createCashOrder } from './helpers.js'
import { loadConfig, configProblems } from '../src/config.js'
import { minimalPayment } from '../src/payments/mercadopago.js'
import { signSession } from '../src/auth/service.js'

let app
beforeEach(async () => { await resetDb(); ({ app } = makeTestApp()) })
afterAll(() => prisma.$disconnect())

const testConfig = (over) => ({ ...loadConfig({ ...process.env, NODE_ENV: 'test' }), ...over })

test('en producción no arranca con secretos de ejemplo ni URLs sin https', () => {
  const env = { NODE_ENV: 'production', JWT_SECRET: 'cambiar-esto', MP_ACCESS_TOKEN: 'APP_USR-123', MP_WEBHOOK_SECRET: '', PUBLIC_URL: 'http://api.fino.com', DATABASE_URL: 'postgresql://u:p@db.example.com:5432/fino' }
  const p = configProblems(loadConfig(env), env).join('\n')
  expect(p).toMatch(/JWT_SECRET/)
  expect(p).toMatch(/MP_WEBHOOK_SECRET/)
  expect(p).toMatch(/PUBLIC_URL tiene que ser https/)
  expect(p).toMatch(/sslmode=require/)

  const ok = { NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(48), SMTP_URL: 'smtps://u:p@smtp.example.com', MAIL_FROM: 'FINO <hola@fino.com>', PUBLIC_URL: 'https://api.fino.com', WEB_URL: 'https://fino.com', LOCAL_URL: 'https://local.fino.com', DATABASE_URL: 'postgresql://u:p@db.example.com:5432/fino?sslmode=require' }
  expect(configProblems(loadConfig(ok), ok)).toEqual([])
  expect(configProblems(loadConfig({ NODE_ENV: 'development' }), {})).toEqual([])
  const halfPush = { ...ok, VAPID_PUBLIC_KEY: 'BPub' }
  expect(configProblems(loadConfig(halfPush), halfPush).join(' ')).toMatch(/VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY van juntas/)
  const noSubject = { ...ok, VAPID_PUBLIC_KEY: 'BPub', VAPID_PRIVATE_KEY: 'priv' }
  expect(configProblems(loadConfig(noSubject), noSubject).join(' ')).toMatch(/VAPID_SUBJECT falta/)
})

test('la API manda cabeceras de seguridad', async () => {
  const r = await request(app).get('/api/health')
  expect(r.headers['x-content-type-options']).toBe('nosniff')
  expect(r.headers['strict-transport-security']).toBeDefined()
  expect(r.headers['x-frame-options']).toBe('SAMEORIGIN')
  expect(r.headers['x-powered-by']).toBeUndefined()
})

test('un POST con la cookie pero desde otro sitio se rechaza (CSRF)', async () => {
  const a = await agentAs(app, 'cliente')
  const order = await createCashOrder(a)
  const evil = await a.post(`/api/orders/${order.id}/cancel`).set('Origin', 'https://sitio-malo.com')
  expect(evil.status).toBe(403)
  expect(evil.body.error.code).toBe('origen_no_permitido')
  const ok = await a.post(`/api/orders/${order.id}/cancel`).set('Origin', 'http://localhost:5173')
  expect(ok.status).toBe(200)
})

test('cookie de sesión: HttpOnly, SameSite=Lax y Secure en producción', async () => {
  const { app: prod } = makeTestApp({ config: testConfig({ production: true }) })
  const c = (await request(prod).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'fino1234' })).headers['set-cookie'][0]
  expect(c).toMatch(/HttpOnly/)
  expect(c).toMatch(/SameSite=Lax/)
  expect(c).toMatch(/Secure/)
})

test('después de 10 claves mal, 429 aunque la siguiente sea correcta', async () => {
  const { app: limited } = makeTestApp({ config: testConfig({ rateLimit: true }) })
  for (let i = 0; i < 10; i++) {
    expect((await request(limited).post('/api/auth/login').send({ email: 'staff@fino.test', password: `mala-${i}` })).status).toBe(401)
  }
  const r = await request(limited).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'fino1234' })
  expect(r.status).toBe(429)
  expect(r.body.error.code).toBe('demasiados_intentos')
})

test('un cliente no puede llenar la tablet de pedidos: el séptimo en 10 min da 429', async () => {
  const { app: limited } = makeTestApp({ config: testConfig({ rateLimit: true }) })
  const a = await agentAs(limited, 'cliente')
  for (let i = 0; i < 6; i++) await createCashOrder(a)
  await expect(createCashOrder(a)).rejects.toThrow(/429/)
})

test('una cookie firmada con otra versión de sesión no sirve', async () => {
  const a = await agentAs(app, 'cliente')
  await prisma.user.update({ where: { id: a.user.id }, data: { sesionVersion: { increment: 1 } } })
  expect((await a.get('/api/auth/me')).status).toBe(401)
  const { token } = signSession({ ...a.user, sesionVersion: 1 }, 'test-secret')
  expect((await request(app).get('/api/auth/me').set('Cookie', `fino_session=${token}`)).status).toBe(200)
})

test('el rol sale de la base, no de la cookie: un staff degradado pierde el acceso', async () => {
  const a = await agentAs(app, 'staff')
  expect((await a.get('/api/staff/orders')).status).toBe(200)
  await prisma.user.update({ where: { id: a.user.id }, data: { rol: 'cliente' } })
  expect((await a.get('/api/staff/orders')).status).toBe(403)
})

test('eliminar la cuenta borra los datos personales, cierra la sesión y deja los pedidos sin datos', async () => {
  const a = await agentAs(app, 'cliente', { nombre: 'Tomás Rodríguez' })
  const order = await createCashOrder(a)
  // con un pedido en curso, no
  expect((await a.delete('/api/auth/me')).body.error.code).toBe('pedido_en_curso')
  await a.post(`/api/orders/${order.id}/cancel`)

  expect((await a.delete('/api/auth/me')).status).toBe(204)
  expect((await a.get('/api/auth/me')).status).toBe(401)
  const u = await prisma.user.findUnique({ where: { id: a.user.id } })
  expect(u).toMatchObject({ nombre: 'Cuenta eliminada', telefono: '', passwordHash: null, googleId: null })
  expect(u.email).toMatch(/@fino\.invalid$/)
  expect(await prisma.order.count({ where: { clienteId: a.user.id } })).toBe(1)
  // puede volver a registrarse con el mismo email
  const again = await request(app).post('/api/auth/register').send({ nombre: 'Tomás', email: a.user.email, telefono: '1154328817', password: 'secreta123' })
  expect(again.status).toBe(201)
})

test('el personal no se borra solo', async () => {
  const a = await agentAs(app, 'staff')
  expect((await a.delete('/api/auth/me')).status).toBe(403)
})

test('del pago de Mercado Pago no se guardan datos del pagador ni de la tarjeta', () => {
  const raw = {
    id: 123, status: 'approved', status_detail: 'accredited', transaction_amount: 14500, currency_id: 'ARS', payment_method_id: 'visa',
    payer: { email: 'tomas@x.com', identification: { type: 'DNI', number: '30111222' } },
    card: { first_six_digits: '450995', last_four_digits: '3704', cardholder: { name: 'TOMAS RODRIGUEZ' } },
  }
  const m = minimalPayment(raw)
  expect(m).toMatchObject({ id: '123', status: 'approved', transaction_amount: 14500 })
  expect(JSON.stringify(m)).not.toMatch(/30111222|3704|450995|tomas/i)
})
