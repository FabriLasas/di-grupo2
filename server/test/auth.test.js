import { test, expect, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { prisma, resetDb, makeTestApp, agentAs, createCashOrder } from './helpers.js'

let app
beforeEach(async () => { await resetDb(); ({ app } = makeTestApp()) })
afterAll(() => prisma.$disconnect())

const tomas = { nombre: 'Tomás Rodríguez', email: 'tomas@x.com', telefono: '1154328817', password: 'secreta123' }

test('registro crea cliente y deja sesión', async () => {
  const a = request.agent(app)
  const r = await a.post('/api/auth/register').send(tomas)
  expect(r.status).toBe(201)
  expect(r.body.user.rol).toBe('cliente')
  expect(r.body.user.passwordHash).toBeUndefined()
  expect(r.headers['set-cookie'][0]).toMatch(/fino_session=.*HttpOnly/i)
  const me = await a.get('/api/auth/me')
  expect(me.status).toBe(200)
  expect(me.body.user.email).toBe('tomas@x.com')
})

test('email repetido → 409 email_en_uso', async () => {
  await request(app).post('/api/auth/register').send(tomas)
  const r = await request(app).post('/api/auth/register').send({ ...tomas, email: 'TOMAS@x.com' })
  expect(r.status).toBe(409)
  expect(r.body.error.code).toBe('email_en_uso')
})

test('login con clave mala → 401 credenciales_invalidas', async () => {
  const r = await request(app).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'mala-clave' })
  expect(r.status).toBe(401)
  expect(r.body.error.code).toBe('credenciales_invalidas')
})

test('cookie de staff dura 12 h y la de cliente 30 días', async () => {
  const s = await request(app).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'fino1234' })
  expect(s.headers['set-cookie'][0]).toMatch(/Max-Age=43200/)
  const c = await request(app).post('/api/auth/register').send(tomas)
  expect(c.headers['set-cookie'][0]).toMatch(/Max-Age=2592000/)
})

test('logout borra la sesión', async () => {
  const a = await agentAs(app, 'cliente')
  expect((await a.post('/api/auth/logout')).status).toBe(204)
  expect((await a.get('/api/auth/me')).status).toBe(401)
})

test('sin sesión → 401 no_autenticado', async () => {
  const r = await request(app).get('/api/auth/me')
  expect(r.status).toBe(401)
  expect(r.body.error.code).toBe('no_autenticado')
})

test('cliente no puede crear usuarios → 403 sin_permiso', async () => {
  const a = await agentAs(app, 'cliente')
  const r = await a.post('/api/admin/users').send({ nombre: 'Agus', email: 'agus@fino.test', telefono: '1100000002', password: 'agus12345', rol: 'staff' })
  expect(r.status).toBe(403)
  expect(r.body.error.code).toBe('sin_permiso')
})

test('admin crea usuario de staff', async () => {
  const a = await agentAs(app, 'admin')
  const r = await a.post('/api/admin/users').send({ nombre: 'Agus', email: 'agus@fino.test', telefono: '1100000002', password: 'agus12345', rol: 'staff' })
  expect(r.status).toBe(201)
  expect(r.body.user.rol).toBe('staff')
})

test('body inválido → 400 validacion con details', async () => {
  const r = await request(app).post('/api/auth/register').send({ email: 'no-email' })
  expect(r.status).toBe(400)
  expect(r.body.error.code).toBe('validacion')
  expect(Array.isArray(r.body.error.details)).toBe(true)
})

test('con COOKIE_SAMESITE=none la cookie sale SameSite=None y Secure (web y API en dominios distintos)', async () => {
  const { loadConfig } = await import('../src/config.js')
  const { app: cross } = makeTestApp({ config: loadConfig({ ...process.env, COOKIE_SAMESITE: 'none' }) })
  const r = await request(cross).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'fino1234' })
  expect(r.headers['set-cookie'][0]).toMatch(/SameSite=None/)
  expect(r.headers['set-cookie'][0]).toMatch(/Secure/)
})

// --- Login con Google (el verificador real se reemplaza por uno falso: "token|sub|email|si/no") ---
const fakeGoogle = async (credential) => {
  const [, sub, email, verified = 'si'] = credential.split('|')
  if (!sub) throw new Error('firma inválida')
  return { sub, email, emailVerified: verified === 'si', nombre: 'Lucía Pérez' }
}
const cred = (sub, email, verified) => ['tok-de-google-de-prueba', sub, email, verified].filter(Boolean).join('|')

test('config expone el client id sólo si Google está configurado', async () => {
  expect((await request(app).get('/api/auth/config')).body.googleClientId).toBeNull()
  const { loadConfig } = await import('../src/config.js')
  const { app: g } = makeTestApp({ google: fakeGoogle, config: loadConfig({ ...process.env, GOOGLE_CLIENT_ID: 'abc.apps.googleusercontent.com' }) })
  expect((await request(g).get('/api/auth/config')).body.googleClientId).toBe('abc.apps.googleusercontent.com')
})

test('sin GOOGLE_CLIENT_ID → 503 google_no_configurado', async () => {
  const r = await request(app).post('/api/auth/google').send({ credential: cred('g1', 'lu@gmail.com') })
  expect(r.status).toBe(503)
})

test('Google crea un cliente nuevo sin teléfono, lo completa y después puede pedir', async () => {
  const { app: g } = makeTestApp({ google: fakeGoogle })
  const a = request.agent(g)
  const r = await a.post('/api/auth/google').send({ credential: cred('g1', 'lu@gmail.com') })
  expect(r.status).toBe(200)
  expect(r.body.user).toMatchObject({ nombre: 'Lucía Pérez', email: 'lu@gmail.com', telefono: '', rol: 'cliente' })
  expect(r.headers['set-cookie'][0]).toMatch(/Max-Age=2592000/)

  await expect(createCashOrder(a)).rejects.toThrow(/409.*falta_telefono/)

  expect((await a.patch('/api/auth/me').send({ telefono: '12' })).status).toBe(400)
  const p = await a.patch('/api/auth/me').send({ telefono: '1155550000' })
  expect(p.body.user.telefono).toBe('1155550000')
  const order = await createCashOrder(a)
  expect(order.cliente.telefono).toBe('1155550000')

  // segunda vez: misma cuenta, no duplica
  const again = await request(g).post('/api/auth/google').send({ credential: cred('g1', 'lu@gmail.com') })
  expect(again.body.user.id).toBe(r.body.user.id)
  expect(await prisma.user.count({ where: { email: 'lu@gmail.com' } })).toBe(1)
})

test('Google con el email de una cuenta con clave YA confirmada: se vinculan y la clave sigue andando', async () => {
  const { app: g, deps } = makeTestApp({ google: fakeGoogle })
  const a = request.agent(g)
  const reg = await a.post('/api/auth/register').send(tomas)
  await request(g).post('/api/auth/verify-email').send({ token: deps.mailer.tokenFor('tomas@x.com', '/verificar') })

  const r = await request(g).post('/api/auth/google').send({ credential: cred('g2', 'tomas@x.com') })
  expect(r.body.user.id).toBe(reg.body.user.id)
  expect((await a.get('/api/auth/me')).status).toBe(200)
  expect((await request(g).post('/api/auth/login').send({ email: tomas.email, password: tomas.password })).status).toBe(200)
})

test('Google con el email de una cuenta con clave SIN confirmar: se queda la cuenta, se borra la clave y se cierran las sesiones', async () => {
  const { app: g } = makeTestApp({ google: fakeGoogle })
  // alguien registró la cuenta con clave (sin verificar el email) y tiene la sesión abierta
  const intruso = request.agent(g)
  const reg = await intruso.post('/api/auth/register').send(tomas)
  expect((await intruso.get('/api/auth/me')).status).toBe(200)

  const r = await request(g).post('/api/auth/google').send({ credential: cred('g2', 'tomas@x.com') })
  expect(r.body.user.id).toBe(reg.body.user.id)
  expect(r.body.user.telefono).toBe(tomas.telefono)
  // la sesión vieja ya no sirve y la clave tampoco
  expect((await intruso.get('/api/auth/me')).status).toBe(401)
  const l = await request(g).post('/api/auth/login').send({ email: tomas.email, password: tomas.password })
  expect(l.body.error.code).toBe('cuenta_google')
})

test('cuenta creada con Google: login y registro con clave avisan que use Google', async () => {
  const { app: g } = makeTestApp({ google: fakeGoogle })
  await request(g).post('/api/auth/google').send({ credential: cred('g3', 'lu@gmail.com') })
  const l = await request(g).post('/api/auth/login').send({ email: 'lu@gmail.com', password: 'loquesea1' })
  expect(l.status).toBe(401)
  expect(l.body.error.code).toBe('cuenta_google')
  const reg = await request(g).post('/api/auth/register').send({ ...tomas, email: 'lu@gmail.com' })
  expect(reg.body.error.code).toBe('cuenta_google')
})

test('Google rechaza tokens inválidos, emails sin verificar y cuentas del staff', async () => {
  const { app: g } = makeTestApp({ google: fakeGoogle })
  expect((await request(g).post('/api/auth/google').send({ credential: 'x'.repeat(30) })).body.error.code).toBe('google_invalido')
  expect((await request(g).post('/api/auth/google').send({ credential: cred('g4', 'nv@gmail.com', 'no') })).body.error.code).toBe('google_invalido')
  const s = await request(g).post('/api/auth/google').send({ credential: cred('g5', 'staff@fino.test') })
  expect(s.status).toBe(403)
  expect(s.body.error.code).toBe('google_solo_clientes')
})
