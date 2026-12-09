import { test, expect } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp, USER } from './utils.jsx'

const SIN_CONFIRMAR = { ...USER, emailVerificado: false }

test('con el email sin confirmar aparece el aviso y se puede reenviar', async () => {
  const calls = mockApi({ 'GET /api/auth/me': () => [200, { user: SIN_CONFIRMAR }], 'POST /api/auth/verify-email/resend': () => [204, null] })
  renderApp('/')
  expect(await screen.findByText(/Confirmá tu email/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Reenviar email' }))
  expect(await screen.findByRole('status')).toHaveTextContent('¡Enviado!')
  expect(calls.filter((c) => c.path === '/api/auth/verify-email/resend')).toHaveLength(1)
})

test('con el email confirmado no hay aviso', async () => {
  mockApi({ 'GET /api/auth/me': () => [200, { user: USER }] })
  renderApp('/')
  expect(await screen.findByRole('link', { name: 'Mis pedidos' })).toBeInTheDocument()
  expect(screen.queryByText(/Confirmá tu email/)).not.toBeInTheDocument()
})

test('el link de confirmación confirma una sola vez y saca el aviso', async () => {
  const calls = mockApi({
    'GET /api/auth/me': () => [200, { user: SIN_CONFIRMAR }],
    'POST /api/auth/verify-email': () => [200, { user: USER }],
  })
  renderApp('/verificar?token=token-de-prueba-largo-1234567890')
  expect(await screen.findByRole('heading', { name: '¡Email confirmado!' })).toBeInTheDocument()
  const posts = calls.filter((c) => c.path === '/api/auth/verify-email')
  expect(posts).toHaveLength(1)
  expect(posts[0].body).toEqual({ token: 'token-de-prueba-largo-1234567890' })
  expect(screen.queryByText(/Confirmá tu email/)).not.toBeInTheDocument()
})

test('link vencido: explica y ofrece reenviar si hay sesión sin confirmar', async () => {
  mockApi({
    'GET /api/auth/me': () => [200, { user: SIN_CONFIRMAR }],
    'POST /api/auth/verify-email': () => [400, { error: { code: 'link_invalido', message: 'x' } }],
  })
  renderApp('/verificar?token=token-vencido-largo-1234567890')
  expect(await screen.findByRole('heading', { name: 'El link no sirve' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Reenviar email' })).toBeInTheDocument()
})

test('olvidé mi contraseña: desde el ingreso, pide el email y avisa sin revelar si existe', async () => {
  const calls = mockApi({ 'POST /api/auth/forgot-password': () => [204, null] })
  renderApp('/ingresar')
  await userEvent.click(await screen.findByRole('link', { name: '¿Olvidaste tu contraseña?' }))
  await userEvent.type(await screen.findByLabelText('Email'), 'tomas@x.com')
  await userEvent.click(screen.getByRole('button', { name: 'Mandame el link' }))
  expect(await screen.findByRole('heading', { name: 'Revisá tu email' })).toBeInTheDocument()
  expect(screen.getByText(/Si hay una cuenta con/)).toBeInTheDocument()
  expect(calls.find((c) => c.path === '/api/auth/forgot-password').body).toEqual({ email: 'tomas@x.com' })
})

test('clave nueva desde el link: guarda, entra y vuelve al menú', async () => {
  const calls = mockApi({ 'POST /api/auth/reset-password': (b) => (b.password.length < 8 ? [400, { error: { code: 'validacion', message: 'x' } }] : [200, { user: USER }]) })
  renderApp('/recuperar?token=token-reset-largo-1234567890')
  await userEvent.type(await screen.findByLabelText('Clave nueva'), 'corta')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar y entrar' }))
  expect(await screen.findByText('Usá al menos 8 caracteres.')).toBeInTheDocument()
  await userEvent.clear(screen.getByLabelText(/^Clave nueva/))
  await userEvent.type(screen.getByLabelText(/^Clave nueva/), 'otra-clave-123')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar y entrar' }))
  expect(await screen.findByRole('heading', { name: 'Menú Fino' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Mis pedidos' })).toBeInTheDocument()
  expect(calls.filter((c) => c.path === '/api/auth/reset-password').at(-1).body).toEqual({ token: 'token-reset-largo-1234567890', password: 'otra-clave-123' })
})

test('link de clave vencido: lo dice y ofrece pedir otro', async () => {
  mockApi({ 'POST /api/auth/reset-password': () => [400, { error: { code: 'link_invalido', message: 'x' } }] })
  renderApp('/recuperar?token=token-reset-vencido-1234567890')
  await userEvent.type(await screen.findByLabelText('Clave nueva'), 'otra-clave-123')
  await userEvent.click(screen.getByRole('button', { name: 'Guardar y entrar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('El link venció')
  expect(screen.getByRole('link', { name: 'Pedir otro link' })).toBeInTheDocument()
})
