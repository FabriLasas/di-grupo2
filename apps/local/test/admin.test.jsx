import { test, expect, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp, makeClock, STAFF } from './utils.jsx'

const ADMIN = { ...STAFF, id: 'a1', nombre: 'Admin Fino', email: 'admin@fino.test', rol: 'admin' }
const v = (id, nombre, precio, activa = true) => ({ id, nombre, precio, orden: 0, activa })
const prod = (id, categoriaId, nombre, precioBase, extra = {}) => ({ id, categoriaId, nombre, descripcion: null, precioBase, sinTacc: false, agotado: false, activo: true, orden: 0, variantes: [], ...extra })
const MENU = {
  categorias: [
    { id: 'c1', nombre: 'Hamburguesas', orden: 0, activa: true, productos: [
      prod('p1', 'c1', 'Fino', 14500, { sinTacc: true, descripcion: 'Doble carne' }),
      prod('p2', 'c1', 'Cheeseburger', 9500, { variantes: [v('v1', 'Simple', 9500), v('v2', 'Doble', 13500), v('v3', 'Triple', 16500)] }),
    ] },
    { id: 'c2', nombre: 'Bebidas', orden: 1, activa: true, productos: [prod('p3', 'c2', 'Agua mineral', 4000)] },
  ],
  extras: [{ id: 'e1', nombre: 'Dip Fino', precio: 2000, activo: true }],
}
const STORE = { abierto: true, pausado: false, demoraBaseMin: 10, horario: { 1: [['20:00', '00:30']] } }
const USERS = [
  { ...ADMIN, activo: true, creadoEn: '2026-11-01T00:00:00.000Z' },
  { id: 's2', nombre: 'Agus Pérez', email: 'agus@fino.test', telefono: '1100000002', rol: 'staff', activo: true, creadoEn: '2026-11-01T00:00:00.000Z' },
]

function adminApi(extra = {}) {
  return mockApi({
    'GET /api/auth/me': () => [200, { user: ADMIN }],
    'GET /api/admin/menu': () => [200, MENU],
    'GET /api/admin/store': () => [200, STORE],
    'GET /api/admin/users': () => [200, { users: USERS }],
    ...extra,
  })
}
const openAdmin = async () => {
  renderApp('/', { clock: makeClock(), dinger: { unlocked: true, unlock() {}, ding() {} } })
  await userEvent.click(await screen.findByRole('tab', { name: 'Administración' }))
}

test('el personal no ve la pestaña de administración', async () => {
  mockApi()
  renderApp('/', { clock: makeClock(), dinger: { unlocked: true, unlock() {}, ding() {} } })
  await screen.findByRole('tab', { name: 'Historial' })
  expect(screen.queryByRole('tab', { name: 'Administración' })).toBeNull()
})

test('cambiar el precio de un tamaño: la vista previa cambia y se guarda solo ese cambio', async () => {
  const calls = adminApi({ 'PATCH /api/admin/variants/v2': (b) => [200, { variant: { id: 'v2', ...b } }] })
  await openAdmin()
  await userEvent.click(await screen.findByRole('button', { name: /Cheeseburger/ }))
  expect(screen.getByRole('heading', { level: 1, name: 'Cheeseburger' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()

  const doble = screen.getByLabelText('Precio de Doble')
  await userEvent.clear(doble)
  await userEvent.type(doble, '14000')
  expect(doble).toHaveValue('14.000')
  expect(screen.getByText('Doble $14.000')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  await screen.findByText('Guardaste Cheeseburger.')
  const writes = calls.filter((c) => c.method !== 'GET')
  expect(writes).toEqual([{ method: 'PATCH', path: '/api/admin/variants/v2', query: {}, body: { precio: 14000 } }])
})

test('con cambios sin guardar no deja pasar a otro producto', async () => {
  adminApi()
  await openAdmin()
  const nombre = await screen.findByLabelText('Nombre')
  await userEvent.type(nombre, ' doble')
  await userEvent.click(screen.getByRole('button', { name: /Agua mineral/ }))
  expect(screen.getByRole('alert')).toHaveTextContent('Tenés cambios sin guardar en Fino doble')
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Fino doble')
  await userEvent.click(screen.getByRole('button', { name: 'Descartar' }))
  await userEvent.click(screen.getByRole('button', { name: /Agua mineral/ }))
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Agua mineral')
})

test('quitar un tamaño guardado lo da de baja (no lo borra)', async () => {
  const calls = adminApi({ 'PATCH /api/admin/variants/v3': (b) => [200, { variant: { id: 'v3', ...b } }] })
  await openAdmin()
  await userEvent.click(await screen.findByRole('button', { name: /Cheeseburger/ }))
  await userEvent.click(screen.getByRole('button', { name: 'Quitar Triple' }))
  expect(screen.queryByLabelText('Precio de Triple')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  await vi.waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ path: '/api/admin/variants/v3', body: { activa: false } }))
})

test('producto nuevo: avisa si falta el precio y después lo crea en la categoría elegida', async () => {
  const calls = adminApi({ 'POST /api/admin/products': (b) => [201, { product: { id: 'p9', ...b } }] })
  await openAdmin()
  await userEvent.click(await screen.findByRole('button', { name: '+ Producto nuevo' }))
  await userEvent.type(screen.getByLabelText('Nombre'), 'Flan')
  await userEvent.selectOptions(screen.getByLabelText('Categoría'), 'Bebidas')
  await userEvent.click(screen.getByRole('button', { name: 'Crear producto' }))
  expect(screen.getByRole('alert')).toHaveTextContent('Poné el precio')
  expect(calls.some((c) => c.method === 'POST')).toBe(false)

  await userEvent.type(screen.getByLabelText('Precio único'), '4500')
  await userEvent.click(screen.getByRole('button', { name: 'Crear producto' }))
  await vi.waitFor(() => expect(calls.find((c) => c.method === 'POST')).toMatchObject({ path: '/api/admin/products', body: { categoriaId: 'c2', nombre: 'Flan', precioBase: 4500, sinTacc: false } }))
})

test('marcar agotado desde la ficha', async () => {
  const calls = adminApi({ 'PATCH /api/admin/products/p1': (b) => [200, { product: { id: 'p1', ...b } }] })
  await openAdmin()
  const sw = await screen.findByRole('switch', { name: 'Agotado' })
  expect(sw).toHaveAttribute('aria-checked', 'false')
  await userEvent.click(sw)
  expect(screen.getByText('Agotado', { selector: '.tags span' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Guardar cambios' }))
  await vi.waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ path: '/api/admin/products/p1', body: { agotado: true } }))
})

test('categorías: subir una cambia el orden de las dos', async () => {
  const calls = adminApi({ 'PATCH /api/admin/categories/c1': () => [200, {}], 'PATCH /api/admin/categories/c2': () => [200, {}] })
  await openAdmin()
  await userEvent.click(await screen.findByRole('button', { name: 'Categorías' }))
  await userEvent.click(screen.getByRole('button', { name: 'Subir Bebidas' }))
  await vi.waitFor(() => expect(calls.filter((c) => c.method === 'PATCH').map((c) => [c.path, c.body.orden])).toEqual([
    ['/api/admin/categories/c2', 0], ['/api/admin/categories/c1', 1],
  ]))
})

test('horario: agregar una franja y guardar manda el horario completo', async () => {
  const calls = adminApi({ 'PATCH /api/admin/store': (b) => [200, { ...b, aceptaPedidos: true, demoraMin: 15 }] })
  await openAdmin()
  await userEvent.click(screen.getByRole('tab', { name: 'Horario' }))
  const days = await screen.findByRole('list', { name: 'Días de la semana' })
  const martes = within(days).getAllByRole('listitem')[1]
  expect(martes).toHaveTextContent('Cerrado')
  await userEvent.click(within(martes).getByRole('button', { name: '+ Franja' }))
  expect(within(martes).getByLabelText('Martes, abre')).toHaveValue('20:00')
  expect(within(days).getAllByRole('listitem')[0]).toHaveTextContent('del día siguiente')
  await userEvent.click(screen.getByRole('button', { name: 'Más minutos' }))
  await userEvent.click(screen.getByRole('button', { name: 'Guardar horario' }))
  await screen.findByText('Horario guardado. La web ya lo usa.')
  const body = calls.find((c) => c.method === 'PATCH').body
  expect(body.horario['2']).toEqual([['20:00', '00:30']])
  expect(body.horario['1']).toEqual([['20:00', '00:30']])
  expect(body.demoraBaseMin).toBe(15)
})

test('personal: dar de baja pide confirmación; a uno mismo no se lo puede dar de baja', async () => {
  const calls = adminApi({ 'PATCH /api/admin/users/s2': (b) => [200, { user: { ...USERS[1], ...b } }] })
  await openAdmin()
  await userEvent.click(screen.getByRole('tab', { name: 'Personal' }))
  const list = await screen.findByRole('list', { name: 'Personas del local' })
  const [yo, agus] = within(list).getAllByRole('listitem')
  expect(within(yo).queryByRole('button', { name: 'Dar de baja' })).toBeNull()
  expect(within(yo).getByRole('button', { name: 'Personal' })).toBeDisabled()

  await userEvent.click(within(agus).getByRole('button', { name: 'Dar de baja' }))
  expect(within(agus).getByRole('alert')).toHaveTextContent('¿Dar de baja a Agus Pérez?')
  expect(calls.some((c) => c.method === 'PATCH')).toBe(false)
  await userEvent.click(within(agus).getByRole('button', { name: 'Dar de baja' }))
  await vi.waitFor(() => expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ path: '/api/admin/users/s2', body: { activo: false } }))
})

test('personal: agregar una persona y cambiar mi clave', async () => {
  const calls = adminApi({
    'POST /api/admin/users': (b) => [201, { user: { id: 's3', ...b, activo: true } }],
    'POST /api/auth/password': () => [204, null],
  })
  await openAdmin()
  await userEvent.click(screen.getByRole('tab', { name: 'Personal' }))
  const form = await screen.findByRole('form', { name: 'Agregar persona' })
  await userEvent.type(within(form).getByLabelText('Nombre'), 'Lola Díaz')
  await userEvent.type(within(form).getByLabelText('Email'), 'lola@fino.test')
  await userEvent.type(within(form).getByLabelText('Teléfono'), '1100000003')
  await userEvent.type(within(form).getByLabelText('Clave inicial'), 'lola-clave-1')
  await userEvent.click(within(form).getByRole('button', { name: 'Admin' }))
  await userEvent.click(within(form).getByRole('button', { name: 'Agregar' }))
  await vi.waitFor(() => expect(calls.find((c) => c.path === '/api/admin/users' && c.method === 'POST').body).toEqual({ nombre: 'Lola Díaz', email: 'lola@fino.test', telefono: '1100000003', password: 'lola-clave-1', rol: 'admin' }))

  const mine = screen.getByRole('form', { name: 'Cambiar mi clave' })
  await userEvent.type(within(mine).getByLabelText('Clave actual'), 'fino1234')
  await userEvent.type(within(mine).getByLabelText('Clave nueva'), 'corta')
  await userEvent.click(within(mine).getByRole('button', { name: 'Cambiar mi clave' }))
  expect(within(mine).getByRole('alert')).toHaveTextContent('8 caracteres')
  await userEvent.type(within(mine).getByLabelText('Clave nueva'), '-ahora-larga')
  await userEvent.click(within(mine).getByRole('button', { name: 'Cambiar mi clave' }))
  await screen.findByText('Cambiaste tu clave. Se cerraron tus otras sesiones.')
  expect(calls.find((c) => c.path === '/api/auth/password').body).toEqual({ actual: 'fino1234', nueva: 'corta-ahora-larga' })
})
