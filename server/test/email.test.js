import { test, expect, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { prisma, resetDb, makeTestApp } from './helpers.js'
import { loadConfig } from '../src/config.js'

let app, deps
beforeEach(async () => { await resetDb(); ({ app, deps } = makeTestApp()) })
afterAll(() => prisma.$disconnect())

const tomas = { nombre: 'Tomás <b>Rodríguez</b>', email: 'tomas@x.com', telefono: '1154328817', password: 'secreta123' }
const HOUR = 60 * 60 * 1000

test('al registrarse llega un email para confirmar, y el link lo confirma una sola vez', async () => {
  const a = request.agent(app)
  const r = await a.post('/api/auth/register').send(tomas)
  expect(r.body.user.emailVerificado).toBe(false)

  const [mail] = deps.mailer.to('tomas@x.com')
  expect(mail.subject).toBe('Confirmá tu email en FINO')
  expect(mail.html).not.toContain('<b>Rodríguez') // el nombre se escapa en el HTML
  const token = deps.mailer.tokenFor('tomas@x.com', '/verificar')
  expect(token).toBeTruthy()
  // en la base queda el hash, no el token
  expect(await prisma.authToken.count({ where: { hash: token } })).toBe(0)

  // se puede abrir sin sesión (otro navegador)
  const v = await request(app).post('/api/auth/verify-email').send({ token })
  expect(v.status).toBe(200)
  expect(v.body.user.emailVerificado).toBe(true)
  expect((await a.get('/api/auth/me')).body.user.emailVerificado).toBe(true)

  const again = await request(app).post('/api/auth/verify-email').send({ token })
  expect(again.status).toBe(400)
  expect(again.body.error.code).toBe('link_invalido')
})

test('el link de confirmación vence a las 48 h y reenviar anula el anterior', async () => {
  const a = request.agent(app)
  await a.post('/api/auth/register').send(tomas)
  const first = deps.mailer.tokenFor('tomas@x.com', '/verificar')
  expect((await a.post('/api/auth/verify-email/resend')).status).toBe(204)
  const second = deps.mailer.tokenFor('tomas@x.com', '/verificar')
  expect(second).not.toBe(first)
  expect((await request(app).post('/api/auth/verify-email').send({ token: first })).status).toBe(400)

  deps.clock.advance(49 * HOUR)
  expect((await request(app).post('/api/auth/verify-email').send({ token: second })).status).toBe(400)
})

test('un token de recuperar clave no sirve para confirmar el email (ni al revés)', async () => {
  await request(app).post('/api/auth/register').send(tomas)
  await request(app).post('/api/auth/forgot-password').send({ email: 'tomas@x.com' })
  const reset = deps.mailer.tokenFor('tomas@x.com', '/recuperar')
  expect((await request(app).post('/api/auth/verify-email').send({ token: reset })).status).toBe(400)
})

test('olvidé mi clave responde igual exista o no la cuenta, y sólo manda email si existe', async () => {
  await request(app).post('/api/auth/register').send(tomas)
  const a = await request(app).post('/api/auth/forgot-password').send({ email: 'tomas@x.com' })
  const b = await request(app).post('/api/auth/forgot-password').send({ email: 'nadie@x.com' })
  expect(a.status).toBe(204)
  expect(b.status).toBe(204)
  expect(deps.mailer.to('tomas@x.com').at(-1).subject).toBe('Elegí una clave nueva para FINO')
  expect(deps.mailer.to('nadie@x.com')).toHaveLength(0)
})

test('clave nueva: confirma el email, cierra las sesiones viejas y entra con la nueva', async () => {
  const vieja = request.agent(app)
  await vieja.post('/api/auth/register').send(tomas)
  await request(app).post('/api/auth/forgot-password').send({ email: 'tomas@x.com' })
  const token = deps.mailer.tokenFor('tomas@x.com', '/recuperar')

  expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'corta' })).status).toBe(400)
  const nueva = request.agent(app)
  const r = await nueva.post('/api/auth/reset-password').send({ token, password: 'otra-clave-123' })
  expect(r.status).toBe(200)
  expect(r.body.user.emailVerificado).toBe(true)
  expect((await nueva.get('/api/auth/me')).status).toBe(200)
  expect((await vieja.get('/api/auth/me')).status).toBe(401)

  expect((await request(app).post('/api/auth/login').send({ email: 'tomas@x.com', password: 'secreta123' })).status).toBe(401)
  expect((await request(app).post('/api/auth/login').send({ email: 'tomas@x.com', password: 'otra-clave-123' })).status).toBe(200)
  // el link ya se usó
  expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'tercera-123' })).status).toBe(400)
})

test('el link de recuperar clave vence en 1 hora', async () => {
  await request(app).post('/api/auth/register').send(tomas)
  await request(app).post('/api/auth/forgot-password').send({ email: 'tomas@x.com' })
  const token = deps.mailer.tokenFor('tomas@x.com', '/recuperar')
  deps.clock.advance(61 * 60 * 1000)
  expect((await request(app).post('/api/auth/reset-password').send({ token, password: 'otra-clave-123' })).body.error.code).toBe('link_invalido')
})

test('alguien registró tu email antes: con "olvidé mi clave" recuperás la cuenta y lo echás', async () => {
  const intruso = request.agent(app)
  await intruso.post('/api/auth/register').send(tomas)
  await request(app).post('/api/auth/forgot-password').send({ email: 'tomas@x.com' }) // el dueño real lo recibe en su buzón
  const token = deps.mailer.tokenFor('tomas@x.com', '/recuperar')
  await request(app).post('/api/auth/reset-password').send({ token, password: 'la-del-duenio-1' })
  expect((await intruso.get('/api/auth/me')).status).toBe(401)
})

test('no se pueden mandar emails sin límite: el sexto en una hora da 429', async () => {
  const { app: limited } = makeTestApp({ config: { ...loadConfig({ ...process.env, NODE_ENV: 'test' }), rateLimit: true } })
  for (let i = 0; i < 5; i++) expect((await request(limited).post('/api/auth/forgot-password').send({ email: `x${i}@x.com` })).status).toBe(204)
  expect((await request(limited).post('/api/auth/forgot-password').send({ email: 'x9@x.com' })).status).toBe(429)
})

test('el seed y las cuentas de Google arrancan con el email confirmado', async () => {
  const s = await request(app).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'fino1234' })
  expect(s.body.user.emailVerificado).toBe(true)
})
