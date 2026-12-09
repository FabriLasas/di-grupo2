import { Router } from 'express'
import { z } from 'zod'
import { formatOrderNumber } from '@fino/shared'
import { HttpError } from '../lib/errors.js'
import { buildXlsx } from '../lib/xlsx.js'
import { buildReport, jornadaDe, ESTADO_LABEL, MEDIO_LABEL, MAX_DIAS } from './service.js'

const fecha = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), 'Fecha inválida')
const rangoSchema = z.object({ desde: fecha.optional(), hasta: fecha.optional() })

function rango(req, clock) {
  const p = rangoSchema.safeParse(req.query)
  if (!p.success) throw new HttpError(400, 'validacion', 'Las fechas van como AAAA-MM-DD.')
  const hoy = jornadaDe(clock.now())
  const hasta = p.data.hasta ?? p.data.desde ?? hoy
  const desde = p.data.desde ?? hasta
  if (desde > hasta) throw new HttpError(400, 'validacion', 'La fecha "desde" es posterior a "hasta".')
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86_400_000 + 1
  if (dias > MAX_DIAS) throw new HttpError(400, 'validacion', `Elegí como mucho ${MAX_DIAS} días.`)
  return { desde, hasta }
}

const fechaCorta = (iso) => iso.split('-').reverse().join('-')

/** /api/admin/reports (va detrás de requireRole('admin') en admin/routes.js). */
export function reportRoutes(deps) {
  const r = Router()

  r.get('/', async (req, res) => {
    res.set('Cache-Control', 'no-store')
    res.json(await buildReport(deps, rango(req, deps.clock)))
  })

  r.get('/export.xlsx', async (req, res) => {
    const rep = await buildReport(deps, rango(req, deps.clock))
    const s = rep.resumen
    const periodo = rep.desde === rep.hasta ? fechaCorta(rep.desde) : `${fechaCorta(rep.desde)} al ${fechaCorta(rep.hasta)}`
    const xlsx = buildXlsx([
      {
        name: 'Resumen',
        columns: [{ header: 'Concepto', width: 30 }, { header: 'Pedidos', type: 'int', width: 10 }, { header: 'Importe', type: 'money', width: 16 }],
        rows: [
          ['Período', periodo],
          ['Ventas', s.pedidos, s.ventas],
          ['Ticket promedio', null, s.ticketPromedio],
          ['Efectivo', s.porMedio.efectivo.pedidos, s.porMedio.efectivo.total],
          ['Tarjeta', s.porMedio.tarjeta.pedidos, s.porMedio.tarjeta.total],
          ['Mercado Pago', s.porMedio.mp.pedidos, s.porMedio.mp.total],
          ['No retirados (pagaban en el local)', s.noRetirados.pedidos, s.noRetirados.total],
          ['Rechazados', s.rechazados],
          ['Cancelados', s.cancelados],
          ['Todavía en curso', s.enCurso.pedidos, s.enCurso.total],
          ['La jornada va de 6:00 a 6:00 del día siguiente.'],
        ],
      },
      {
        name: 'Por día',
        columns: [{ header: 'Jornada', type: 'date', width: 12 }, { header: 'Pedidos', type: 'int', width: 10 }, { header: 'Ventas', type: 'money', width: 14 }, { header: 'Efectivo', type: 'money', width: 14 }, { header: 'Tarjeta', type: 'money', width: 14 }, { header: 'Mercado Pago', type: 'money', width: 14 }],
        rows: rep.porDia.map((d) => [d.fecha, d.pedidos, d.total, d.efectivo, d.tarjeta, d.mp]),
      },
      {
        name: 'Productos',
        columns: [{ header: 'Producto', width: 32 }, { header: 'Unidades', type: 'int', width: 10 }, { header: 'Importe', type: 'money', width: 14 }],
        rows: rep.productos.map((p) => [p.nombre, p.unidades, p.total]),
      },
      {
        name: 'Pedidos',
        columns: [{ header: 'Número', width: 9 }, { header: 'Jornada', type: 'date', width: 12 }, { header: 'Hora', type: 'time', width: 7 }, { header: 'Estado', width: 16 }, { header: 'Medio de pago', width: 14 }, { header: 'Total', type: 'money', width: 12 }, { header: 'Cuenta como venta', width: 10 }, { header: 'Cliente', width: 24 }],
        rows: rep.pedidos.map((o) => [formatOrderNumber(o.numero), o.jornada, o.hora, ESTADO_LABEL[o.estado], MEDIO_LABEL[o.medio], o.total, o.venta ? 'Sí' : 'No', o.cliente]),
      },
    ])
    const nombre = rep.desde === rep.hasta ? `fino-ventas-${rep.desde}.xlsx` : `fino-ventas-${rep.desde}-al-${rep.hasta}.xlsx`
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombre}"`,
      'Cache-Control': 'no-store',
    })
    res.send(xlsx)
  })

  return r
}
