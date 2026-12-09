import { test, expect } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp, USER } from './utils.jsx'

const ME = (user = USER) => ({ 'GET /api/auth/me': () => [200, { user }] })

test('se llega desde el encabezado y desde Mis pedidos', async () => {
  mockApi({ ...ME(), 'GET /api/orders/mine': () => [200, { orders: [] }] })
  renderApp('/mis-pedidos')
  expect(await screen.findByText(/Tus datos, tu clave y la baja de la cuenta están en/)).toBeInTheDocument()
  await userEvent.click(within(screen.getByRole('navigation', { name: 'Cuenta' })).getByRole('link', { name: 'Mi cuenta' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Mi cuenta' })).toBeInTheDocument()
})

test('corregir nombre y teléfono: manda solo lo que cambió y actualiza la sesión', async () => {
  const calls = mockApi({ ...ME(), 'PATCH /api/auth/me': (b) => [200, { user: { ...USER, ...b } }] })
  renderApp('/mi-cuenta')
  const save = await screen.findByRole('button', { name: 'Guardar cambios' })
  expect(save).toBeDisabled()
  expect(screen.getByText('tomas@x.com')).toBeInTheDocument()
  expect(screen.getByText('Confirmado')).toBeInTheDocument()

  const nombre = screen.getByLabelText('Nombre')
  await userEvent.clear(nombre)
  await userEvent.type(nombre, 'T')
  await userEvent.click(save)
  expect(screen.getByText('Poné tu nombre (al menos 2 letras).')).toBeInTheDocument()
  expect(calls.some((c) => c.method === 'PATCH')).toBe(false)

  await userEvent.type(nombre, 'omás R.')
  await userEvent.click(save)
  expect(await screen.findByRole('status')).toHaveTextContent('Guardamos tus datos.')
  expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ nombre: 'Tomás R.' })
  expect(screen.getByRole('button', { name: 'Guardar cambios' })).toBeDisabled()
})

test('cambiar la clave: valida, avisa si la actual está mal y confirma', async () => {
  let ok = false
  const calls = mockApi({
    ...ME(),
    'POST /api/auth/password': () => (ok ? [204, null] : [400, { error: { code: 'clave_incorrecta', message: 'La clave actual no es correcta.' } }]),
  })
  renderApp('/mi-cuenta')
  const actual = await screen.findByLabelText('Clave actual')
  const nueva = screen.getByLabelText('Clave nueva')
  expect(actual).toHaveAttribute('type', 'password')
  await userEvent.click(screen.getByLabelText('Mostrar las claves'))
  expect(actual).toHaveAttribute('type', 'text')

  await userEvent.type(actual, 'vieja1234')
  await userEvent.type(nueva, 'corta')
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar clave' }))
  expect(screen.getByText('La clave nueva tiene que tener al menos 8 caracteres.')).toBeInTheDocument()

  await userEvent.type(nueva, '-y-larga')
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar clave' }))
  expect(await screen.findByText('La clave actual no es correcta.')).toBeInTheDocument()
  expect(actual).toHaveAttribute('aria-invalid', 'true')

  ok = true
  await userEvent.click(screen.getByRole('button', { name: 'Cambiar clave' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Cambiaste tu clave. Cerramos tu sesión en los otros dispositivos.')
  expect(calls.filter((c) => c.path === '/api/auth/password').at(-1).body).toEqual({ actual: 'vieja1234', nueva: 'corta-y-larga' })
  expect(actual).toHaveValue('')
})

test('cuenta de Google sin clave: ofrece mandarle el link para crearla', async () => {
  const google = { ...USER, tieneClave: false, conGoogle: true, emailVerificado: false }
  const calls = mockApi({ ...ME(google), 'POST /api/auth/forgot-password': () => [204, null] })
  renderApp('/mi-cuenta')
  expect(await screen.findByText(/Entrás con Google/)).toBeInTheDocument()
  expect(screen.queryByLabelText('Clave actual')).toBeNull()
  expect(screen.getByText('Sin confirmar')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Mandarme el link' }))
  expect(await screen.findByRole('status')).toHaveTextContent('Te mandamos el link a tomas@x.com.')
  expect(calls.find((c) => c.path === '/api/auth/forgot-password').body).toEqual({ email: 'tomas@x.com' })
})

test('descargar mis datos baja el archivo de la API', async () => {
  mockApi(ME())
  renderApp('/mi-cuenta')
  const link = await screen.findByRole('link', { name: 'Descargar mis datos' })
  expect(link).toHaveAttribute('href', '/api/auth/me/export')
  expect(link).toHaveAttribute('download', 'fino-mis-datos.json')
})

test('sin sesión manda a ingresar', async () => {
  mockApi()
  renderApp('/mi-cuenta')
  expect(await screen.findByRole('heading', { name: /Ingresá|Ingresar/ })).toBeInTheDocument()
})
