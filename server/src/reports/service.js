// Reportes de ventas. Todo se cuenta por "jornada": de 6:00 a 6:00 del día siguiente (hora de Buenos Aires),
// así un turno que cierra a la 1 de la mañana queda entero en el día en que empezó.

import { jornadaDe, inicioJornada, sumarDias, diasEntre, TZ_OFFSET_H } from '@fino/shared'

export { jornadaDe }

export const MAX_DIAS = 366
export const ESTADO_LABEL = {
  pendiente_pago: 'Esperando el pago', por_aceptar: 'Por aceptar', en_cocina: 'En cocina', para_retirar: 'Para retirar',
  entregado: 'Entregado', rechazado: 'Rechazado', cancelado: 'Cancelado', no_retirado: 'No retirado',
}
export const MEDIO_LABEL = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', mp: 'Mercado Pago' }
const EN_CURSO = ['por_aceptar', 'en_cocina', 'para_retirar']

const horaLocal = (date) => new Date(date.getTime() - TZ_OFFSET_H * 3_600_000).toISOString().slice(11, 16)

export const medioDe = (o) => (o.metodoPago === 'mp' ? 'mp' : o.detallePagoLocal === 'tarjeta' ? 'tarjeta' : 'efectivo')

/**
 * Plata que efectivamente entró: pedidos entregados, y los de Mercado Pago que no pasaron a retirar
 * (ya estaban cobrados y no se devuelven). Rechazados y cancelados se devuelven o nunca se cobraron.
 */
export function esVenta(o) {
  if (o.estado === 'entregado') return o.metodoPago === 'local' || o.payments[0]?.estado === 'aprobado'
  if (o.estado === 'no_retirado') return o.metodoPago === 'mp' && o.payments[0]?.estado === 'aprobado'
  return false
}

const ORDER_SELECT = {
  id: true, numero: true, estado: true, metodoPago: true, detallePagoLocal: true, total: true, creadoEn: true, motivoRechazo: true,
  cliente: { select: { nombre: true } },
  payments: { orderBy: { creadoEn: 'desc' }, take: 1, select: { estado: true } },
  items: { select: { productoId: true, varianteId: true, cantidad: true, precioUnitario: true, producto: { select: { nombre: true } }, variante: { select: { nombre: true } } } },
}

async function pedidosEntre(prisma, desde, hasta) {
  return prisma.order.findMany({
    where: { creadoEn: { gte: inicioJornada(desde), lt: inicioJornada(sumarDias(hasta, 1)) } },
    orderBy: { creadoEn: 'asc' },
    select: ORDER_SELECT,
  })
}

const vacio = () => ({ pedidos: 0, total: 0 })

function resumir(orders) {
  const r = { ventas: 0, pedidos: 0, ticketPromedio: 0, porMedio: { efectivo: vacio(), tarjeta: vacio(), mp: vacio() }, noRetirados: vacio(), rechazados: 0, cancelados: 0, enCurso: vacio() }
  for (const o of orders) {
    if (esVenta(o)) {
      r.ventas += o.total; r.pedidos++
      const m = r.porMedio[medioDe(o)]; m.pedidos++; m.total += o.total
    }
    if (o.estado === 'no_retirado' && o.metodoPago === 'local') { r.noRetirados.pedidos++; r.noRetirados.total += o.total }
    if (o.estado === 'rechazado') r.rechazados++
    if (o.estado === 'cancelado') r.cancelados++
    if (EN_CURSO.includes(o.estado)) { r.enCurso.pedidos++; r.enCurso.total += o.total }
  }
  r.ticketPromedio = r.pedidos ? Math.round(r.ventas / r.pedidos) : 0
  return r
}

/**
 * Reporte de las jornadas desde..hasta (inclusive).
 * @param {{ prisma: import('@prisma/client').PrismaClient }} deps
 */
export async function buildReport({ prisma }, { desde, hasta }) {
  const n = diasEntre(desde, hasta)
  // Un día se compara con el mismo día de la semana anterior (un martes con otro martes);
  // un período más largo, con el período de igual largo inmediatamente anterior.
  const antDesde = n === 1 ? sumarDias(desde, -7) : sumarDias(desde, -n)
  const antHasta = n === 1 ? antDesde : sumarDias(desde, -1)
  const [orders, anteriores] = await Promise.all([pedidosEntre(prisma, desde, hasta), pedidosEntre(prisma, antDesde, antHasta)])

  const porDia = new Map(Array.from({ length: n }, (_, i) => [sumarDias(desde, i), { fecha: sumarDias(desde, i), pedidos: 0, total: 0, efectivo: 0, tarjeta: 0, mp: 0 }]))
  const porHora = Array.from({ length: 24 }, (_, h) => ({ hora: h, pedidos: 0, total: 0 }))
  const productos = new Map()

  for (const o of orders) {
    if (!esVenta(o)) continue
    const d = porDia.get(jornadaDe(o.creadoEn))
    d.pedidos++; d.total += o.total; d[medioDe(o)] += o.total
    const h = porHora[Number(horaLocal(o.creadoEn).slice(0, 2))]
    h.pedidos++; h.total += o.total
    for (const it of o.items) {
      const key = `${it.productoId}:${it.varianteId ?? ''}`
      const p = productos.get(key) ?? { nombre: it.variante ? `${it.producto.nombre} ${it.variante.nombre}` : it.producto.nombre, unidades: 0, total: 0 }
      p.unidades += it.cantidad; p.total += it.precioUnitario * it.cantidad
      productos.set(key, p)
    }
  }

  const ant = resumir(anteriores)
  return {
    desde, hasta, dias: n,
    resumen: resumir(orders),
    anterior: { desde: antDesde, hasta: antHasta, ventas: ant.ventas, pedidos: ant.pedidos },
    porDia: [...porDia.values()],
    porHora,
    productos: [...productos.values()].sort((a, b) => b.unidades - a.unidades || b.total - a.total || a.nombre.localeCompare(b.nombre, 'es')),
    pedidos: orders.map((o) => ({
      numero: o.numero, jornada: jornadaDe(o.creadoEn), hora: horaLocal(o.creadoEn), estado: o.estado,
      medio: medioDe(o), total: o.total, venta: esVenta(o), cliente: o.cliente.nombre,
    })),
  }
}
