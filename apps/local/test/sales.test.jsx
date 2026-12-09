import { test, expect, vi, beforeEach, afterEach } from 'vitest'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { mockApi, renderApp, makeClock, STAFF } from './utils.jsx'

const ADMIN = { ...STAFF, id: 'a1', nombre: 'Admin Fino', email: 'admin@fino.test', rol: 'admin' }
const medio = (pedidos, total) => ({ pedidos, total })
const hours = (map) => Array.from({ length: 24 }, (_, h) => ({ hora: h, pedidos: map[h] ?? 0, total: (map[h] ?? 0) * 15000 }))

/** Reporte como lo devuelve /api/admin/reports. */
function report(desde, hasta = desde, over = {}) {
  const dias = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1
  return {
    desde, hasta, dias,
    resumen: {
      ventas: 412500, pedidos: 27, ticketPromedio: 15278,
      porMedio: { efectivo: medio(9, 128000), tarjeta: medio(6, 96500), mp: medio(12, 188000) },
      noRetirados: medio(1, 14500), rechazados: 2, cancelados: 1, enCurso: medio(4, 60000),
    },
    anterior: { desde: '2026-10-27', hasta: '2026-10-27', ventas: 368000, pedidos: 24 },
    porDia: Array.from({ length: dias }, (_, i) => ({ fecha: new Date(Date.parse(desde) + i * 86_400_000).toISOString().slice(0, 10), pedidos: 3, total: 45000, efectivo: 45000, tarjeta: 0, mp: 0 })),
    porHora: hours({ 19: 2, 20: 6, 21: 9, 22: 6, 23: 3, 0: 1 }),
    productos: [
      { nombre: 'Papas fritas', unidades: 10, total: 40000 }, { nombre: 'Fino', unidades: 9, total: 130500 },
      { nombre: 'Gaseosa', unidades: 9, total: 36000 }, { nombre: 'Cheeseburger Doble', unidades: 6, total: 81000 },
      { nombre: 'Crispino', unidades: 4, total: 64000 }, { nombre: 'Veggie', unidades: 2, total: 35000 },
    ],
    pedidos: [],
    ...over,
  }
}

function salesApi(handler = (u) => [200, report(u.searchParams.get('desde'), u.searchParams.get('hasta'))]) {
  return mockApi({ 'GET /api/auth/me': () => [200, { user: ADMIN }], 'GET /api/admin/reports': (_b, _c, u) => handler(u) })
}
async function openSales() {
  renderApp('/', { clock: makeClock(), dinger: { unlocked: true, unlock() {}, ding() {} } })
  await userEvent.click(await screen.findByRole('tab', { name: 'Administración' }))
  await userEvent.click(screen.getByRole('tab', { name: 'Ventas' }))
}
const reportCalls = (calls) => calls.filter((c) => c.path === '/api/admin/reports').map((c) => c.query)

// Martes 3/11/2026 21:14 en Buenos Aires
beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-03T21:14:00-03:00')) })
afterEach(() => vi.useRealTimers())

test('el cierre del día: medios de pago, total y lo que no se cobró', async () => {
  const calls = salesApi()
  await openSales()
  const receipt = await screen.findByRole('region', { name: 'Cierre de caja' })
  expect(within(receipt).getByText('Cierre de caja')).toBeInTheDocument()
  expect(within(receipt).getByText('Martes 3 de noviembre')).toBeInTheDocument()
  expect(within(receipt).getByText('de 6:00 a 6:00 del miércoles')).toBeInTheDocument()
  const row = (name) => within(receipt).getByText(name, { selector: 'dt' }).closest('.ln')
  expect(row(/^Efectivo/)).toHaveTextContent('Efectivo (9)$128.000')
  expect(row(/^Mercado Pago/)).toHaveTextContent('Mercado Pago (12)$188.000')
  expect(row(/^Total/)).toHaveTextContent('Total (27)$412.500')
  expect(row(/^No retirados/)).toHaveTextContent('No retirados (1)$14.500 sin cobrar')
  expect(row(/^Todavía en curso/)).toHaveTextContent('4')
  expect(screen.getByRole('heading', { level: 1, name: 'Martes 3' })).toBeInTheDocument()
  expect(reportCalls(calls)).toEqual([{ desde: '2026-11-03', hasta: '2026-11-03' }])
  expect(screen.getByRole('link', { name: 'Descargar Excel' })).toHaveAttribute('href', '/api/admin/reports/export.xlsx?desde=2026-11-03&hasta=2026-11-03')
  // la impresión está oculta (el local usa Maxirest); el Excel queda
  expect(screen.queryByRole('button', { name: 'Imprimir cierre' })).toBeNull()
  expect(document.querySelector('.print-ticket')).toBeNull()
})

test('con VITE_IMPRESION=1 aparece "Imprimir cierre"', async () => {
  vi.stubEnv('VITE_IMPRESION', '1')
  window.print = vi.fn()
  salesApi()
  await openSales()
  await userEvent.click(await screen.findByRole('button', { name: 'Imprimir cierre' }))
  expect(window.print).toHaveBeenCalled()
  expect(document.querySelector('.print-ticket')).toHaveTextContent('FINO - CIERRE DE CAJA')
  vi.unstubAllEnvs()
})

test('a la 1 de la mañana "Hoy" sigue siendo la jornada que empezó el día anterior', async () => {
  vi.setSystemTime(new Date('2026-11-04T01:10:00-03:00'))
  const calls = salesApi()
  await openSales()
  await screen.findByRole('heading', { level: 1, name: 'Martes 3' })
  expect(reportCalls(calls)[0]).toEqual({ desde: '2026-11-03', hasta: '2026-11-03' })
})

test('pedidos por hora en el orden de la jornada, con el pico marcado; lo más vendido y la comparación', async () => {
  salesApi()
  await openSales()
  const items = (await screen.findAllByTitle(/ h: \d+ pedidos$/)).map((li) => li.getAttribute('title'))
  expect(items.slice(0, 6)).toEqual(['19 h: 2 pedidos', '20 h: 6 pedidos', '21 h: 9 pedidos', '22 h: 6 pedidos', '23 h: 3 pedidos', '0 h: 1 pedidos'])
  expect(screen.getByTitle('21 h: 9 pedidos')).toHaveAttribute('data-peak', 'true')

  const rank = screen.getByRole('heading', { name: 'Lo más vendido' }).parentElement
  expect(within(rank).getAllByRole('listitem')).toHaveLength(5)
  await userEvent.click(within(rank).getByRole('button', { name: 'Ver los 6' }))
  expect(within(rank).getAllByRole('listitem')).toHaveLength(6)

  expect(screen.getByText('+12 %')).toBeInTheDocument()
  expect(screen.getByText(/contra el martes pasado/)).toHaveTextContent('contra el martes pasado ($368.000)')
  expect(screen.getByText('$15.278')).toBeInTheDocument()
})

test('cambiar de período: ayer, la semana (desde el lunes), el mes y fechas elegidas', async () => {
  const calls = salesApi()
  await openSales()
  await screen.findByRole('heading', { level: 1, name: 'Martes 3' })

  await userEvent.click(screen.getByRole('button', { name: 'Ayer' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Lunes 2' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Esta semana' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Del 2 al 3 de noviembre' })).toBeInTheDocument()
  expect(screen.getByText('Resumen de caja')).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Pedidos por hora, sumando los 2 días' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Por día' }))
  expect(screen.getByRole('heading', { name: 'Pedidos por día' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Este mes' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Noviembre' })).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Elegir fechas' }))
  const desde = screen.getByLabelText('Desde')
  const hasta = screen.getByLabelText('Hasta')
  await userEvent.clear(desde); await userEvent.type(desde, '2026-10-28')
  await userEvent.clear(hasta); await userEvent.type(hasta, '2026-11-02')
  await userEvent.click(screen.getByRole('button', { name: 'Ver' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Del 28 de octubre al 2 de noviembre' })).toBeInTheDocument()

  expect(reportCalls(calls)).toEqual([
    { desde: '2026-11-03', hasta: '2026-11-03' },
    { desde: '2026-11-02', hasta: '2026-11-02' },
    { desde: '2026-11-02', hasta: '2026-11-03' },
    { desde: '2026-11-01', hasta: '2026-11-03' },
    { desde: '2026-11-03', hasta: '2026-11-03' }, // al abrir "Elegir fechas" muestra hoy hasta que se elige
    { desde: '2026-10-28', hasta: '2026-11-02' },
  ])
})

test('sin ventas todavía y sin dato para comparar', async () => {
  salesApi((u) => [200, report(u.searchParams.get('desde'), u.searchParams.get('hasta'), {
    resumen: { ventas: 0, pedidos: 0, ticketPromedio: 0, porMedio: { efectivo: medio(0, 0), tarjeta: medio(0, 0), mp: medio(0, 0) }, noRetirados: medio(0, 0), rechazados: 0, cancelados: 0, enCurso: medio(0, 0) },
    anterior: { desde: '2026-10-27', hasta: '2026-10-27', ventas: 0, pedidos: 0 },
    porHora: hours({}), productos: [],
  })])
  await openSales()
  expect(await screen.findByText('Todavía no hay ventas en esta jornada.')).toBeInTheDocument()
  expect(screen.getByText('Sin ventas todavía.')).toBeInTheDocument()
  expect(screen.getByText(/no hubo ventas para comparar/)).toBeInTheDocument()
  expect(screen.queryByText('Todavía en curso')).toBeNull()
})

test('si falla la carga muestra el error y deja reintentar', async () => {
  let fail = true
  salesApi((u) => (fail ? [500, { error: { code: 'error', message: 'No pudimos cargar las ventas.' } }] : [200, report(u.searchParams.get('desde'))]))
  await openSales()
  expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos cargar las ventas.')
  fail = false
  await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }))
  expect(await screen.findByText('Cierre de caja')).toBeInTheDocument()
})
