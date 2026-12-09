import { test, expect, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { prisma, resetDb, makeTestApp, agentAs, menuIds } from './helpers.js'

let app, deps
beforeEach(async () => { await resetDb(); ({ app, deps } = makeTestApp()) })
afterAll(() => prisma.$disconnect())

// ---------- Menú ----------

test('GET /admin/menu trae también lo inactivo; staff y clientes no entran', async () => {
  await prisma.product.updateMany({ where: { nombre: 'Oreo' }, data: { activo: false } })
  const staff = await agentAs(app, 'staff')
  expect((await staff.get('/api/admin/menu')).status).toBe(403)
  expect((await request(app).get('/api/admin/menu')).status).toBe(401)

  const admin = await agentAs(app, 'admin')
  const r = await admin.get('/api/admin/menu')
  expect(r.status).toBe(200)
  const oreo = r.body.categorias.flatMap((c) => c.productos).find((p) => p.nombre === 'Oreo')
  expect(oreo.activo).toBe(false)
  expect(r.body.categorias[0]).toMatchObject({ nombre: 'Hamburguesas', activa: true })
})

test('crear categoría la pone al final; desactivarla la saca del menú público', async () => {
  const admin = await agentAs(app, 'admin')
  const c = await admin.post('/api/admin/categories').send({ nombre: 'Postres' })
  expect(c.status).toBe(201)
  const max = await prisma.category.aggregate({ _max: { orden: true } })
  expect(c.body.category.orden).toBe(max._max.orden)

  await admin.post('/api/admin/products').send({ categoriaId: c.body.category.id, nombre: 'Flan', precioBase: 4000 })
  expect((await request(app).get('/api/menu')).body.categorias.map((x) => x.nombre)).toContain('Postres')

  expect((await admin.patch(`/api/admin/categories/${c.body.category.id}`).send({ activa: false })).status).toBe(200)
  expect((await request(app).get('/api/menu')).body.categorias.map((x) => x.nombre)).not.toContain('Postres')
})

test('un PATCH vacío o a algo que no existe falla', async () => {
  const admin = await agentAs(app, 'admin')
  const cat = await prisma.category.findFirst()
  expect((await admin.patch(`/api/admin/categories/${cat.id}`).send({})).status).toBe(400)
  expect((await admin.patch('/api/admin/categories/nope').send({ nombre: 'X' })).status).toBe(404)
  expect((await admin.patch('/api/admin/extras/nope').send({ precio: 1 })).status).toBe(404)
})

test('mover un producto a otra categoría valida que exista', async () => {
  const admin = await agentAs(app, 'admin')
  const p = await prisma.product.findFirst({ where: { nombre: 'Veggie' } })
  const sides = await prisma.category.findFirst({ where: { nombre: 'Sides' } })
  expect((await admin.patch(`/api/admin/products/${p.id}`).send({ categoriaId: 'nope' })).status).toBe(404)
  const r = await admin.patch(`/api/admin/products/${p.id}`).send({ categoriaId: sides.id, orden: 0 })
  expect(r.status).toBe(200)
  expect(r.body.product.categoriaId).toBe(sides.id)
})

test('agregar un tamaño y dar de baja otro: el menú y el precio lo respetan', async () => {
  const admin = await agentAs(app, 'admin')
  const p = await prisma.product.findFirst({ where: { nombre: 'Cheeseburger' } })
  const add = await admin.post(`/api/admin/products/${p.id}/variants`).send({ nombre: 'Cuádruple', precio: 20000 })
  expect(add.status).toBe(201)

  const ids = await menuIds()
  const triple = ids.p.Cheeseburger.v.Triple
  expect((await admin.patch(`/api/admin/variants/${triple}`).send({ activa: false })).status).toBe(200)

  const menu = (await request(app).get('/api/menu')).body
  const cb = menu.categorias[0].productos.find((x) => x.nombre === 'Cheeseburger')
  expect(cb.variantes.map((v) => v.nombre)).toEqual(['Simple', 'Doble', 'Cuádruple'])

  // Un carrito viejo con el tamaño dado de baja ya no se puede pedir
  const cliente = await agentAs(app, 'cliente')
  const r = await cliente.post('/api/orders').send({ items: [{ productId: p.id, variantId: triple, cantidad: 1 }], metodoPago: 'local', detallePagoLocal: 'tarjeta', totalEsperado: 1 })
  expect(r.status).toBe(400)
  expect(r.body.error.code).toBe('variante_invalida')
})

test('crear y renombrar un extra', async () => {
  const admin = await agentAs(app, 'admin')
  const c = await admin.post('/api/admin/extras').send({ nombre: 'Dip Picante', precio: 900 })
  expect(c.status).toBe(201)
  const u = await admin.patch(`/api/admin/extras/${c.body.extra.id}`).send({ nombre: 'Dip Muy Picante' })
  expect(u.body.extra).toMatchObject({ nombre: 'Dip Muy Picante', precio: 900, activo: true })
})

test('precios negativos o con decimales se rechazan', async () => {
  const admin = await agentAs(app, 'admin')
  const cat = await prisma.category.findFirst()
  expect((await admin.post('/api/admin/products').send({ categoriaId: cat.id, nombre: 'X', precioBase: -5 })).status).toBe(400)
  expect((await admin.post('/api/admin/extras').send({ nombre: 'X', precio: 10.5 })).status).toBe(400)
})

test('el personal puede marcar agotado, pero no cambiar precios', async () => {
  const staff = await agentAs(app, 'staff')
  const p = await prisma.product.findFirst({ where: { nombre: 'Veggie' } })
  const r = await staff.patch(`/api/staff/products/${p.id}`).send({ agotado: true })
  expect(r.status).toBe(200)
  expect(r.body.product.agotado).toBe(true)
  expect((await staff.patch(`/api/staff/products/${p.id}`).send({ agotado: true, precioBase: 1 })).status).toBe(200)
  expect((await prisma.product.findUnique({ where: { id: p.id } })).precioBase).toBe(p.precioBase)
  expect((await staff.patch(`/api/admin/products/${p.id}`).send({ precioBase: 1 })).status).toBe(403)

  const cliente = await agentAs(app, 'cliente')
  expect((await cliente.patch(`/api/staff/products/${p.id}`).send({ agotado: false })).status).toBe(403)
})

// ---------- Local ----------

test('GET /admin/store devuelve lo guardado', async () => {
  const admin = await agentAs(app, 'admin')
  const r = await admin.get('/api/admin/store')
  expect(r.status).toBe(200)
  expect(r.body).toHaveProperty('horario')
  expect(r.body).toHaveProperty('demoraBaseMin')
  expect(typeof r.body.abierto).toBe('boolean')
})

// ---------- Personal ----------

test('lista solo al personal, no a los clientes', async () => {
  await agentAs(app, 'cliente')
  const admin = await agentAs(app, 'admin')
  const r = await admin.get('/api/admin/users')
  expect(r.status).toBe(200)
  expect(r.body.users.map((u) => u.rol).every((x) => x === 'staff' || x === 'admin')).toBe(true)
  expect(r.body.users[0]).toHaveProperty('activo')
  expect(r.body.users[0]).not.toHaveProperty('passwordHash')
})

test('dar de baja a un empleado cierra su sesión y no lo deja volver a entrar', async () => {
  const staff = await agentAs(app, 'staff')
  expect((await staff.get('/api/staff/orders')).status).toBe(200)

  const admin = await agentAs(app, 'admin')
  const s = await prisma.user.findUnique({ where: { email: 'staff@fino.test' } })
  const r = await admin.patch(`/api/admin/users/${s.id}`).send({ activo: false })
  expect(r.status).toBe(200)
  expect(r.body.user.activo).toBe(false)

  expect((await staff.get('/api/staff/orders')).status).toBe(401)
  const login = await request(app).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'fino1234' })
  expect(login.status).toBe(403)
  expect(login.body.error.code).toBe('cuenta_desactivada')
  // Con clave incorrecta responde como siempre: no revela que la cuenta existe y está de baja
  const bad = await request(app).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'otra-cosa' })
  expect(bad.status).toBe(401)

  // Tampoco recibe el email para recuperar la clave
  await request(app).post('/api/auth/forgot-password').send({ email: 'staff@fino.test' })
  expect(deps.mailer.to('staff@fino.test')).toHaveLength(0)

  // Se lo puede volver a activar
  await admin.patch(`/api/admin/users/${s.id}`).send({ activo: true })
  expect((await request(app).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'fino1234' })).status).toBe(200)
})

test('el admin no puede darse de baja ni quitarse el rol; a otro admin sí', async () => {
  const admin = await agentAs(app, 'admin')
  const me = admin.user
  expect((await admin.patch(`/api/admin/users/${me.id}`).send({ activo: false })).body.error.code).toBe('no_podes_cambiarte')
  expect((await admin.patch(`/api/admin/users/${me.id}`).send({ rol: 'staff' })).body.error.code).toBe('no_podes_cambiarte')
  expect((await admin.patch(`/api/admin/users/${me.id}`).send({ nombre: 'Dueño' })).status).toBe(200)

  const otro = await admin.post('/api/admin/users').send({ nombre: 'Encargada', email: 'enc@fino.test', telefono: '1100000009', password: 'encargada123', rol: 'admin' })
  expect(otro.status).toBe(201)
  expect((await admin.patch(`/api/admin/users/${otro.body.user.id}`).send({ rol: 'staff' })).status).toBe(200)
  const enc = await agentAs(app, 'admin', { email: 'enc@fino.test', password: 'encargada123' })
  expect(enc.user.rol).toBe('staff')
  expect((await enc.get('/api/admin/menu')).status).toBe(403)
})

test('un cliente no se edita desde el panel del personal', async () => {
  const cliente = await agentAs(app, 'cliente')
  const admin = await agentAs(app, 'admin')
  expect((await admin.patch(`/api/admin/users/${cliente.user.id}`).send({ rol: 'admin' })).status).toBe(404)
  expect((await admin.post(`/api/admin/users/${cliente.user.id}/password`).send({ password: 'nuevaclave1' })).status).toBe(404)
})

test('el admin le pone clave nueva a un empleado y le cierra las sesiones', async () => {
  const staff = await agentAs(app, 'staff')
  const admin = await agentAs(app, 'admin')
  const s = await prisma.user.findUnique({ where: { email: 'staff@fino.test' } })
  expect((await admin.post(`/api/admin/users/${s.id}/password`).send({ password: 'corta' })).status).toBe(400)
  expect((await admin.post(`/api/admin/users/${s.id}/password`).send({ password: 'clave-nueva-1' })).status).toBe(204)
  expect((await staff.get('/api/staff/orders')).status).toBe(401)
  expect((await request(app).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'fino1234' })).status).toBe(401)
  expect((await request(app).post('/api/auth/login').send({ email: 'staff@fino.test', password: 'clave-nueva-1' })).status).toBe(200)
  expect((await admin.post(`/api/admin/users/${admin.user.id}/password`).send({ password: 'otra-clave-1' })).body.error.code).toBe('usar_mi_clave')
})

// ---------- Mi clave ----------

test('cambiar mi clave: pide la actual, cierra las otras sesiones y deja esta abierta', async () => {
  const tablet = await agentAs(app, 'staff')
  const celu = await agentAs(app, 'staff')
  expect((await celu.post('/api/auth/password').send({ actual: 'mal', nueva: 'nueva-clave-1' })).body.error.code).toBe('clave_incorrecta')
  expect((await celu.post('/api/auth/password').send({ actual: 'fino1234', nueva: 'fino1234' })).status).toBe(400)
  expect((await celu.post('/api/auth/password').send({ actual: 'fino1234', nueva: 'nueva-clave-1' })).status).toBe(204)
  expect((await celu.get('/api/auth/me')).status).toBe(200)
  expect((await tablet.get('/api/auth/me')).status).toBe(401)
  expect((await request(app).post('/api/auth/password').send({ actual: 'x', nueva: 'nueva-clave-2' })).status).toBe(401)
})
