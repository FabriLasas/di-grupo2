import { test, expect, afterEach, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp, USER } from './utils.jsx'

/** Reemplaza la librería de Google: el botón falso devuelve una credencial al hacer click. */
function fakeGsi() {
  const g = { accounts: { id: {
    initialize: vi.fn((o) => { g.callback = o.callback }),
    renderButton: vi.fn((el) => {
      const b = document.createElement('button')
      b.textContent = 'Continuar con Google'
      b.onclick = () => g.callback({ credential: 'cred-de-google-123' })
      el.appendChild(b)
    }),
  } } }
  window.google = g
  return g
}
afterEach(() => { delete window.google })

const CONFIG = { 'GET /api/auth/config': () => [200, { googleClientId: 'abc.apps.googleusercontent.com' }] }

test('sin GOOGLE_CLIENT_ID no aparece el botón de Google', async () => {
  mockApi({ 'GET /api/auth/config': () => [200, { googleClientId: null }] })
  renderApp('/ingresar')
  expect(await screen.findByRole('heading', { name: 'Ingresá para pedir' })).toBeInTheDocument()
  expect(screen.queryByText('o con tu email')).not.toBeInTheDocument()
})

test('Google con cuenta completa vuelve directo al checkout', async () => {
  const g = fakeGsi()
  const calls = mockApi({ ...CONFIG, 'POST /api/auth/google': () => [200, { user: USER }] })
  renderApp('/checkout')
  await userEvent.click(await screen.findByRole('button', { name: 'Continuar con Google' }))
  expect(g.accounts.id.initialize).toHaveBeenCalledWith(expect.objectContaining({ client_id: 'abc.apps.googleusercontent.com' }))
  expect(calls.find((c) => c.path === '/api/auth/google').body).toEqual({ credential: 'cred-de-google-123' })
  expect(await screen.findByRole('heading', { name: 'Confirmá tu pedido' })).toBeInTheDocument()
})

test('Google con cuenta nueva pide el teléfono y después sigue al checkout', async () => {
  fakeGsi()
  const nuevo = { ...USER, nombre: 'Lucía Pérez', telefono: '' }
  const calls = mockApi({
    ...CONFIG,
    'POST /api/auth/google': () => [200, { user: nuevo }],
    'PATCH /api/auth/me': (b) => (b.telefono.length < 8 ? [400, { error: { code: 'validacion', message: 'x' } }] : [200, { user: { ...nuevo, telefono: b.telefono } }]),
  })
  renderApp('/checkout')
  await userEvent.click(await screen.findByRole('button', { name: 'Continuar con Google' }))
  expect(await screen.findByRole('heading', { name: '¡Hola, Lucía!' })).toBeInTheDocument()
  await userEvent.type(screen.getByLabelText('Teléfono'), '123')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar y seguir' }))
  expect(await screen.findByText(/mínimo 8 números/)).toBeInTheDocument()
  await userEvent.clear(screen.getByLabelText(/^Teléfono/))
  await userEvent.type(screen.getByLabelText(/^Teléfono/), '1155550000')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar y seguir' }))
  expect(await screen.findByRole('heading', { name: 'Confirmá tu pedido' })).toBeInTheDocument()
  expect(calls.filter((c) => c.path === '/api/auth/me' && c.method === 'PATCH').at(-1).body).toEqual({ telefono: '1155550000' })
})

test('error de Google se muestra en la pantalla de ingreso', async () => {
  fakeGsi()
  mockApi({ ...CONFIG, 'POST /api/auth/google': () => [403, { error: { code: 'google_solo_clientes', message: 'x' } }] })
  renderApp('/ingresar')
  await userEvent.click(await screen.findByRole('button', { name: 'Continuar con Google' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('El personal del local ingresa con email y contraseña.')
})

test('sesión de Google sin teléfono no entra a Mis pedidos sin completarlo', async () => {
  mockApi({ 'GET /api/auth/me': () => [200, { user: { ...USER, telefono: '' } }] })
  renderApp('/mis-pedidos')
  expect(await screen.findByRole('button', { name: 'Guardar y seguir' })).toBeInTheDocument()
})
