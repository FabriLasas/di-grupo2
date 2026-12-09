import { test, expect, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { prisma, resetDb, makeTestApp, agentAs, createCashOrder } from './helpers.js'

let app
beforeEach(async () => {
  await resetDb()
  ;({ app } = makeTestApp())
})
afterAll(() => prisma.$disconnect())

test('corregir el nombre y el teléfono desde Mi cuenta', async () => {
  const c = await agentAs(app, 'cliente', { nombre: 'Tomas Rodriguez' })
  expect(c.user).toMatchObject({ tieneClave: true, conGoogle: false })

  let r = await c.patch('/api/auth/me').send({ nombre: '  Tomás Rodríguez ' })
  expect(r.status).toBe(200)
  expect(r.body.user.nombre).toBe('Tomás Rodríguez')

  r = await c.patch('/api/auth/me').send({ nombre: 'Tomás R.', telefono: '1155550000' })
  expect(r.body.user).toMatchObject({ nombre: 'Tomás R.', telefono: '1155550000' })
  expect((await c.get('/api/auth/me')).body.user.nombre).toBe('Tomás R.')

  for (const bad of [{}, { nombre: 'T' }, { telefono: '123' }, { rol: 'admin' }]) {
    const x = await c.patch('/api/auth/me').send(bad)
    expect(x.status, JSON.stringify(bad)).toBe(400)
  }
  expect((await prisma.user.findUnique({ where: { id: c.user.id } })).rol).toBe('cliente')
})

test('descargar mis datos: cuenta, pedidos y notas del local, sin datos de otros ni secretos', async () => {
  const c = await agentAs(app, 'cliente', { nombre: 'Ana Pérez' })
  const otro = await agentAs(app, 'cliente', { nombre: 'Otro Cliente' })
  const o = await createCashOrder(c, { nota: 'Sin servilletas' })
  await createCashOrder(otro)
  const staff = await agentAs(app, 'staff')
  await staff.post(`/api/staff/orders/${o.id}/notes`).send({ texto: 'Pidió que lo llamen al llegar' })

  const r = await c.get('/api/auth/me/export')
  expect(r.status).toBe(200)
  expect(r.headers['content-disposition']).toBe('attachment; filename="fino-mis-datos.json"')
  expect(r.headers['cache-control']).toBe('no-store')
  expect(r.body.cuenta).toMatchObject({ nombre: 'Ana Pérez', email: c.user.email, telefono: c.user.telefono, entraConGoogle: false, tieneClave: true })
  expect(r.body.pedidos).toHaveLength(1)
  expect(r.body.pedidos[0]).toMatchObject({
    numero: '#0001', estado: 'por_aceptar', formaDePago: 'Efectivo en el local', total: 14500, tuNota: 'Sin servilletas',
    productos: [{ cantidad: 1, producto: 'Fino', extras: [], aclaracion: null, sinTacc: false, precioUnitario: 14500 }],
    notasDelLocal: [{ texto: 'Pidió que lo llamen al llegar' }],
  })
  const raw = JSON.stringify(r.body)
  expect(raw).not.toMatch(/passwordHash|sesionVersion|Otro Cliente|staff@fino\.test|Fabri/)
})

test('la descarga pide sesión y es solo para clientes', async () => {
  expect((await request(app).get('/api/auth/me/export')).status).toBe(401)
  const staff = await agentAs(app, 'staff')
  expect((await staff.get('/api/auth/me/export')).status).toBe(403)
})
