import { test, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp, USER, ORDER } from './utils.jsx'

vi.mock('../src/api/socket.js', () => ({ connectSocket: () => ({ close() {} }), subscribeOrder: () => () => {} }))

// Navegador con push: service worker, PushManager y Notification falsos.
const SUB = { endpoint: 'https://fcm.googleapis.com/fcm/send/x1', keys: { p256dh: 'p'.repeat(40), auth: 'a'.repeat(16) } }
let browser
function fakeBrowser({ permission = 'default', answer = 'granted', subscribed = false } = {}) {
  const state = { permission, sub: subscribed ? makeSub() : null, unsubscribed: false }
  function makeSub() { return { endpoint: SUB.endpoint, toJSON: () => ({ ...SUB, expirationTime: null }), unsubscribe: async () => { state.unsubscribed = true; state.sub = null; return true } } }
  const pushManager = {
    getSubscription: async () => state.sub,
    subscribe: vi.fn(async (opts) => { state.opts = opts; state.sub = makeSub(); return state.sub }),
  }
  const reg = { pushManager }
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => reg, ready: Promise.resolve(reg) } })
  window.PushManager = function PushManager() {}
  window.Notification = { get permission() { return state.permission }, requestPermission: vi.fn(async () => { state.permission = answer; return answer }) }
  return state
}
afterEach(() => { delete navigator.serviceWorker; delete window.PushManager; delete window.Notification })
beforeEach(() => { browser = null })

const ROUTES = (extra = {}) => ({
  'GET /api/auth/me': () => [200, { user: USER }],
  'GET /api/orders/o1': () => [200, { order: ORDER }],
  'GET /api/push/config': () => [200, { publicKey: 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U' }],
  'POST /api/push/subscribe': () => [204, null],
  ...extra,
})

test('"Avisame cuando esté listo" pide permiso y registra este celular', async () => {
  browser = fakeBrowser()
  const calls = mockApi(ROUTES())
  renderApp('/pedido/o1')
  await userEvent.click(await screen.findByRole('button', { name: 'Avisame cuando esté listo' }))
  expect(await screen.findByText('Te avisamos en este celular cuando esté listo.')).toBeInTheDocument()
  expect(window.Notification.requestPermission).toHaveBeenCalled()
  expect(browser.opts.userVisibleOnly).toBe(true)
  expect(browser.opts.applicationServerKey).toBeInstanceOf(Uint8Array)
  expect(calls.find((c) => c.path === '/api/push/subscribe').body).toEqual(SUB)
  expect(screen.getByText('También te avisamos por email.')).toBeInTheDocument()
})

test('si niega el permiso no se suscribe y explica cómo activarlo', async () => {
  browser = fakeBrowser({ answer: 'denied' })
  const calls = mockApi(ROUTES())
  renderApp('/pedido/o1')
  await userEvent.click(await screen.findByRole('button', { name: 'Avisame cuando esté listo' }))
  expect(await screen.findByText(/Las notificaciones de FINO están bloqueadas/)).toBeInTheDocument()
  expect(calls.some((c) => c.path === '/api/push/subscribe')).toBe(false)
})

test('si ya estaba activo lo muestra y lo vuelve a registrar', async () => {
  browser = fakeBrowser({ permission: 'granted', subscribed: true })
  const calls = mockApi(ROUTES())
  renderApp('/pedido/o1')
  expect(await screen.findByText('Te avisamos en este celular cuando esté listo.')).toBeInTheDocument()
  expect(calls.filter((c) => c.path === '/api/push/subscribe')).toHaveLength(1)
})

test('sin claves en el server no se ofrece el botón', async () => {
  browser = fakeBrowser()
  mockApi(ROUTES({ 'GET /api/push/config': () => [200, { publicKey: null }] }))
  renderApp('/pedido/o1')
  expect(await screen.findByText('También te avisamos por email.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Avisame cuando esté listo' })).toBeNull()
})

test('con el pedido listo ya no se ofrece', async () => {
  browser = fakeBrowser()
  mockApi(ROUTES({ 'GET /api/orders/o1': () => [200, { order: { ...ORDER, estado: 'para_retirar' } }] }))
  renderApp('/pedido/o1')
  await screen.findByRole('heading', { name: '¡Tu pedido está listo!' })
  expect(screen.queryByRole('button', { name: 'Avisame cuando esté listo' })).toBeNull()
})

test('cerrar sesión da de baja este celular', async () => {
  browser = fakeBrowser({ permission: 'granted', subscribed: true })
  const calls = mockApi(ROUTES({ 'POST /api/push/unsubscribe': () => [204, null], 'POST /api/auth/logout': () => [204, null], 'GET /api/orders/mine': () => [200, { orders: [] }] }))
  renderApp('/mis-pedidos')
  await userEvent.click(await screen.findByRole('button', { name: /Salir|Cerrar sesión/ }))
  await vi.waitFor(() => expect(browser.unsubscribed).toBe(true))
  const paths = calls.map((c) => c.path)
  expect(paths.indexOf('/api/push/unsubscribe')).toBeLessThan(paths.indexOf('/api/auth/logout'))
})
