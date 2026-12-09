import { test, expect } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp, USER } from './utils.jsx'

test('la política de privacidad explica la única cookie y se llega desde el pie y el ingreso', async () => {
  mockApi()
  renderApp('/ingresar')
  expect(await screen.findByRole('link', { name: 'política de privacidad' })).toHaveAttribute('href', '/privacidad')
  await userEvent.click(screen.getByRole('link', { name: 'Privacidad y cookies' }))
  expect(await screen.findByRole('heading', { name: 'Privacidad y cookies' })).toBeInTheDocument()
  expect(screen.getByText('fino_session')).toBeInTheDocument()
  expect(screen.getByText(/Ley Nº 25.326/)).toBeInTheDocument()
})

test('eliminar la cuenta pide confirmación, llama a la API y vuelve al menú sin sesión', async () => {
  const calls = mockApi({
    'GET /api/auth/me': () => [200, { user: USER }],
    'GET /api/orders/mine': () => [200, { orders: [] }],
    'DELETE /api/auth/me': () => [204, null],
  })
  renderApp('/mis-pedidos')
  await userEvent.click(await screen.findByRole('button', { name: 'Eliminar mi cuenta' }))
  expect(calls.some((c) => c.method === 'DELETE')).toBe(false)
  await userEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
  expect(await screen.findByRole('heading', { name: 'Menú Fino' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Ingresar' })).toBeInTheDocument()
  expect(calls.filter((c) => c.method === 'DELETE' && c.path === '/api/auth/me')).toHaveLength(1)
})

test('si hay un pedido en curso, explica por qué no se puede eliminar', async () => {
  mockApi({
    'GET /api/auth/me': () => [200, { user: USER }],
    'GET /api/orders/mine': () => [200, { orders: [] }],
    'DELETE /api/auth/me': () => [409, { error: { code: 'pedido_en_curso', message: 'Tenés un pedido en curso. Podés eliminar tu cuenta cuando lo retires o se cancele.' } }],
  })
  renderApp('/mis-pedidos')
  await userEvent.click(await screen.findByRole('button', { name: 'Eliminar mi cuenta' }))
  await userEvent.click(screen.getByRole('button', { name: 'Sí, eliminar' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Tenés un pedido en curso')
})
