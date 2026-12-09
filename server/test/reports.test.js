import { test, expect, beforeEach, afterAll } from 'vitest'
import { inflateRawSync } from 'node:zlib'
import request from 'supertest'
import { prisma, resetDb, makeTestApp, agentAs, menuIds } from './helpers.js'
import { jornadaDe } from '../src/reports/service.js'

let app, admin, ids, clienteId
beforeEach(async () => {
  await resetDb()
  ;({ app } = makeTestApp()) // reloj: martes 3/11/2026 21:14
  admin = await agentAs(app, 'admin')
  ids = await menuIds()
  clienteId = (await agentAs(app, 'cliente', { nombre: 'Ana Pérez' })).user.id
})
afterAll(() => prisma.$disconnect())

/** Crea un pedido directo en la base, con la fecha y el estado que haga falta. */
async function pedido({ at, estado = 'entregado', medio = 'efectivo', pago, items = [['Fino', null, 1]] }) {
  const lines = await Promise.all(items.map(async ([prod, variante, cantidad]) => {
    const p = await prisma.product.findUnique({ where: { id: ids.p[prod].id }, include: { variants: true } })
    const v = variante ? p.variants.find((x) => x.nombre === variante) : null
    return { productoId: p.id, varianteId: v?.id ?? null, cantidad, precioUnitario: v?.precio ?? p.precioBase }
  }))
  const total = lines.reduce((a, l) => a + l.precioUnitario * l.cantidad, 0)
  return prisma.order.create({
    data: {
      clienteId, estado, total, creadoEn: new Date(at),
      metodoPago: medio === 'mp' ? 'mp' : 'local', detallePagoLocal: medio === 'mp' ? null : medio,
      items: { create: lines },
      ...(medio === 'mp' ? { payments: { create: { estado: pago ?? 'aprobado', monto: total } } } : {}),
    },
  })
}

test('la jornada va de 6 a 6 (hora de Buenos Aires)', () => {
  expect(jornadaDe(new Date('2026-11-03T23:50:00-03:00'))).toBe('2026-11-03')
  expect(jornadaDe(new Date('2026-11-04T01:30:00-03:00'))).toBe('2026-11-03')
  expect(jornadaDe(new Date('2026-11-04T05:59:00-03:00'))).toBe('2026-11-03')
  expect(jornadaDe(new Date('2026-11-04T06:00:00-03:00'))).toBe('2026-11-04')
})

test('ventas del día, cierre por medio de pago y qué cuenta como venta', async () => {
  await pedido({ at: '2026-11-03T20:10:00-03:00', medio: 'efectivo' }) // 14.500
  await pedido({ at: '2026-11-03T20:40:00-03:00', medio: 'tarjeta', items: [['Cheeseburger', 'Doble', 2]] }) // 27.000
  await pedido({ at: '2026-11-04T00:45:00-03:00', medio: 'mp' }) // después de medianoche: misma jornada
  await pedido({ at: '2026-11-03T21:00:00-03:00', medio: 'mp', estado: 'no_retirado' }) // cobrado y no retirado: venta
  await pedido({ at: '2026-11-03T21:05:00-03:00', medio: 'efectivo', estado: 'no_retirado' }) // no se cobró
  await pedido({ at: '2026-11-03T21:06:00-03:00', medio: 'mp', estado: 'rechazado', pago: 'devuelto' })
  await pedido({ at: '2026-11-03T21:07:00-03:00', medio: 'efectivo', estado: 'cancelado' })
  await pedido({ at: '2026-11-03T21:10:00-03:00', medio: 'efectivo', estado: 'en_cocina' })
  await pedido({ at: '2026-11-04T06:30:00-03:00', medio: 'efectivo' }) // jornada siguiente: no entra

  const r = await admin.get('/api/admin/reports') // sin fechas: la jornada de hoy según el reloj
  expect(r.status).toBe(200)
  expect(r.body.desde).toBe('2026-11-03')
  expect(r.body.resumen).toEqual({
    ventas: 14500 + 27000 + 14500 + 14500, pedidos: 4, ticketPromedio: 17625,
    porMedio: { efectivo: { pedidos: 1, total: 14500 }, tarjeta: { pedidos: 1, total: 27000 }, mp: { pedidos: 2, total: 29000 } },
    noRetirados: { pedidos: 1, total: 14500 }, rechazados: 1, cancelados: 1, enCurso: { pedidos: 1, total: 14500 },
  })
  expect(r.body.productos[0]).toEqual({ nombre: 'Fino', unidades: 3, total: 43500 })
  expect(r.body.productos[1]).toEqual({ nombre: 'Cheeseburger Doble', unidades: 2, total: 27000 })
  expect(r.body.porHora[20]).toEqual({ hora: 20, pedidos: 2, total: 41500 })
  expect(r.body.porHora[0].pedidos).toBe(1)
  expect(r.body.pedidos).toHaveLength(8)
})

test('rango de varios días, días sin ventas en cero y comparación con el período anterior', async () => {
  await pedido({ at: '2026-10-31T21:00:00-03:00' }) // período anterior (29/10 al 31/10)
  await pedido({ at: '2026-11-01T21:00:00-03:00' })
  await pedido({ at: '2026-11-03T21:00:00-03:00', medio: 'mp' })
  const r = await admin.get('/api/admin/reports?desde=2026-11-01&hasta=2026-11-03')
  expect(r.body.dias).toBe(3)
  expect(r.body.porDia.map((d) => [d.fecha, d.pedidos, d.total])).toEqual([['2026-11-01', 1, 14500], ['2026-11-02', 0, 0], ['2026-11-03', 1, 14500]])
  expect(r.body.porDia[2].mp).toBe(14500)
  expect(r.body.anterior).toEqual({ desde: '2026-10-29', hasta: '2026-10-31', ventas: 14500, pedidos: 1 })
})

test('un día solo se compara con el mismo día de la semana anterior', async () => {
  await pedido({ at: '2026-10-27T21:00:00-03:00' }) // martes anterior
  await pedido({ at: '2026-11-02T21:00:00-03:00' }) // ayer: no cuenta para la comparación
  const r = await admin.get('/api/admin/reports?desde=2026-11-03')
  expect(r.body.anterior).toEqual({ desde: '2026-10-27', hasta: '2026-10-27', ventas: 14500, pedidos: 1 })
})

test('valida las fechas y el largo del período', async () => {
  for (const q of ['desde=2026-13-01', 'desde=ayer', 'desde=2026-02-30', 'desde=2026-11-05&hasta=2026-11-01', 'desde=2025-01-01&hasta=2026-11-03']) {
    const r = await admin.get(`/api/admin/reports?${q}`)
    expect(r.status, q).toBe(400)
    expect(r.body.error.code).toBe('validacion')
  }
})

test('solo el administrador ve los reportes', async () => {
  expect((await request(app).get('/api/admin/reports')).status).toBe(401)
  const staff = await agentAs(app, 'staff')
  expect((await staff.get('/api/admin/reports')).status).toBe(403)
  expect((await staff.get('/api/admin/reports/export.xlsx')).status).toBe(403)
})

/** Lee un zip (el .xlsx) y devuelve { nombreDeArchivo: texto }. */
function unzip(buf) {
  const out = {}
  const end = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  let p = buf.readUInt32LE(end + 16)
  for (let i = 0; i < buf.readUInt16LE(end + 10); i++) {
    const comp = buf.readUInt32LE(p + 20); const nameLen = buf.readUInt16LE(p + 28); const off = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    const data = buf.subarray(off + 30 + buf.readUInt16LE(off + 26), off + 30 + buf.readUInt16LE(off + 26) + comp)
    out[name] = inflateRawSync(data).toString('utf8')
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32)
  }
  return out
}

test('exporta a Excel con resumen, días, productos y pedidos', async () => {
  await prisma.user.update({ where: { id: clienteId }, data: { nombre: '=HYPERLINK("http://x","clic") & <b>' } })
  await pedido({ at: '2026-11-03T20:10:00-03:00', medio: 'tarjeta', items: [['Cheeseburger', 'Doble', 1]] })
  const r = await admin.get('/api/admin/reports/export.xlsx?desde=2026-11-03').buffer(true).parse((res, cb) => { const c = []; res.on('data', (d) => c.push(d)); res.on('end', () => cb(null, Buffer.concat(c))) })
  expect(r.status).toBe(200)
  expect(r.headers['content-type']).toBe('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
  expect(r.headers['content-disposition']).toBe('attachment; filename="fino-ventas-2026-11-03.xlsx"')
  const files = unzip(r.body)
  expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet4.xml']))
  expect(files['xl/workbook.xml']).toContain('<sheet name="Por día"')
  expect(files['xl/worksheets/sheet1.xml']).toContain('<t xml:space="preserve">Tarjeta</t></is></c><c r="B6" s="5"><v>1</v></c><c r="C6" s="2"><v>13500</v>')
  expect(files['xl/worksheets/sheet3.xml']).toContain('Cheeseburger Doble')
  // el nombre del cliente va como texto (no fórmula) y escapado
  expect(files['xl/worksheets/sheet4.xml']).toContain('<t xml:space="preserve">=HYPERLINK(&quot;http://x&quot;,&quot;clic&quot;) &amp; &lt;b&gt;</t>')
  expect(files['xl/worksheets/sheet4.xml']).not.toContain('<f>')
  // jornada 3/11/2026 como fecha de Excel y hora 20:10
  expect(files['xl/worksheets/sheet4.xml']).toContain('<c r="B2" s="3"><v>46329</v></c><c r="C2" s="4"><v>0.8402777778</v></c>')
})
