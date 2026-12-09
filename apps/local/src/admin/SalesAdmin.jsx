import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { formatPrice, jornadaDe, sumarDias, diaSemana } from '@fino/shared'
import * as api from '../api/endpoints.js'
import { printingEnabled } from '../lib/features.js'

const money = formatPrice
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const cap = (s) => s[0].toUpperCase() + s.slice(1)
const partes = (iso) => { const [y, m, d] = iso.split('-').map(Number); return { y, m, d } }

/** "Martes 3" */
const diaCorto = (iso) => `${cap(DIAS[diaSemana(iso)])} ${partes(iso).d}`
/** "martes 3 de noviembre" (+ año si no es el actual) */
function diaLargo(iso, hoy) {
  const { y, m, d } = partes(iso)
  return `${DIAS[diaSemana(iso)]} ${d} de ${MESES[m - 1]}${y !== partes(hoy).y ? ` de ${y}` : ''}`
}
/** "Del 2 al 8 de noviembre", "Del 28 de octubre al 3 de noviembre" */
function rangoLargo(desde, hasta, hoy) {
  const a = partes(desde); const b = partes(hasta)
  const anio = (p) => (p.y !== partes(hoy).y ? ` de ${p.y}` : '')
  if (a.y === b.y && a.m === b.m) return `Del ${a.d} al ${b.d} de ${MESES[b.m - 1]}${anio(b)}`
  return `Del ${a.d} de ${MESES[a.m - 1]}${a.y !== b.y ? anio(a) : ''} al ${b.d} de ${MESES[b.m - 1]}${anio(b)}`
}

const PERIODOS = [
  { id: 'hoy', label: 'Hoy' },
  { id: 'ayer', label: 'Ayer' },
  { id: 'semana', label: 'Esta semana' },
  { id: 'mes', label: 'Este mes' },
  { id: 'elegir', label: 'Elegir fechas' },
]
function rangoDe(id, hoy) {
  if (id === 'ayer') { const d = sumarDias(hoy, -1); return { desde: d, hasta: d } }
  if (id === 'semana') return { desde: sumarDias(hoy, -((diaSemana(hoy) + 6) % 7)), hasta: hoy }
  if (id === 'mes') return { desde: `${hoy.slice(0, 8)}01`, hasta: hoy }
  return { desde: hoy, hasta: hoy }
}

function titulo(periodo, r, hoy) {
  if (r.dias === 1) return diaCorto(r.desde)
  if (periodo === 'mes') return cap(MESES[partes(r.desde).m - 1])
  return rangoLargo(r.desde, r.hasta, hoy)
}

/** Pestaña Ventas (boceto A): el cierre como ticket a la izquierda; horas y productos a la derecha. */
export function SalesAdmin() {
  const [hoy, setHoy] = useState(() => jornadaDe(new Date()))
  const [periodo, setPeriodo] = useState('hoy')
  const [custom, setCustom] = useState(null) // { desde, hasta } elegido a mano
  const [draft, setDraft] = useState({ desde: '', hasta: '' })
  const [rep, setRep] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const seq = useRef(0) // descarta respuestas viejas si se cambia de período rápido

  const rango = periodo === 'elegir' && custom ? custom : rangoDe(periodo === 'elegir' ? 'hoy' : periodo, hoy)
  const load = useCallback((quiet = false) => {
    const n = ++seq.current
    if (!quiet) setLoading(true)
    return api.salesReport(rango)
      .then((r) => { if (n === seq.current) { setRep(r); setError(null) } })
      .catch((e) => { if (n === seq.current && !quiet) setError(e) })
      .finally(() => { if (n === seq.current) setLoading(false) })
  }, [rango.desde, rango.hasta]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])

  // Si se está mirando la jornada en curso, se actualiza solo cada minuto y al volver a la pestaña.
  useEffect(() => {
    if (rango.hasta !== hoy) return undefined
    const refresh = () => { setHoy(jornadaDe(new Date())); if (document.visibilityState === 'visible') load(true) }
    const t = setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', refresh)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', refresh) }
  }, [rango.hasta, hoy, load])

  const pick = (id) => {
    setPeriodo(id)
    if (id === 'elegir') setDraft(custom ?? { desde: rango.desde, hasta: rango.hasta })
  }
  const applyCustom = (e) => {
    e.preventDefault()
    if (!draft.desde || !draft.hasta) return
    setCustom(draft.desde <= draft.hasta ? { ...draft } : { desde: draft.hasta, hasta: draft.desde })
  }

  const excel = `/api/admin/reports/export.xlsx?${new URLSearchParams(rango)}`
  return (
    <div className="adm-sales">
      <section className="adm-sales-left" aria-label="Cierre de caja">
        {rep && !error ? <Receipt rep={rep} hoy={hoy} /> : <div className="adm-receipt is-empty" aria-busy={loading}>{error ? null : 'Cargando…'}</div>}
        <div className="adm-sales-acts">
          {printingEnabled() && <button type="button" className="adm-ghost" onClick={() => window.print()} disabled={!rep}>Imprimir cierre</button>}
          <a className="adm-dl" href={excel} download>Descargar Excel</a>
        </div>
      </section>

      <section className="adm-sales-right" aria-busy={loading}>
        <div className="adm-sales-top">
          <h1>{rep ? titulo(periodo, rep, hoy) : ' '}</h1>
          <div className="adm-period" role="group" aria-label="Período">
            {PERIODOS.map((p) => <button key={p.id} type="button" aria-pressed={periodo === p.id} onClick={() => pick(p.id)}>{p.label}</button>)}
          </div>
        </div>
        {periodo === 'elegir' && (
          <form className="adm-range" onSubmit={applyCustom}>
            <label>Desde <input type="date" value={draft.desde} max={hoy} onChange={(e) => setDraft((d) => ({ ...d, desde: e.target.value }))} required /></label>
            <label>Hasta <input type="date" value={draft.hasta} max={hoy} onChange={(e) => setDraft((d) => ({ ...d, hasta: e.target.value }))} required /></label>
            <button type="submit" className="adm-ghost">Ver</button>
            <small>Hasta un año.</small>
          </form>
        )}
        {error && (
          <div className="adm-empty" role="alert"><p>{error.message}</p><button type="button" className="adm-ghost" onClick={() => load()}>Reintentar</button></div>
        )}
        {rep && !error && <>
          <Charts rep={rep} />
          <div className="adm-sales-cols">
            <Products productos={rep.productos} />
            <Facts rep={rep} />
          </div>
        </>}
      </section>
      {printingEnabled() && rep && !error && <PrintReceipt rep={rep} hoy={hoy} />}
    </div>
  )
}

function receiptLines(rep, hoy) {
  const s = rep.resumen
  const unDia = rep.dias === 1
  return {
    title: unDia ? 'Cierre de caja' : 'Resumen de caja',
    sub: unDia ? [cap(diaLargo(rep.desde, hoy)), `de 6:00 a 6:00 del ${DIAS[(diaSemana(rep.desde) + 1) % 7]}`] : [rangoLargo(rep.desde, rep.hasta, hoy), `${rep.dias} jornadas de 6:00 a 6:00`],
    medios: [['Efectivo', s.porMedio.efectivo], ['Tarjeta', s.porMedio.tarjeta], ['Mercado Pago', s.porMedio.mp]],
    total: s,
    notas: [
      ['No retirados', s.noRetirados.pedidos, s.noRetirados.pedidos ? `${money(s.noRetirados.total)} sin cobrar` : '0'],
      ['Rechazados', null, String(s.rechazados)],
      ['Cancelados', null, String(s.cancelados)],
      ...(s.enCurso.pedidos ? [['Todavía en curso', null, String(s.enCurso.pedidos)]] : []),
    ],
  }
}

function Receipt({ rep, hoy }) {
  const l = receiptLines(rep, hoy)
  return (
    <div className="adm-receipt">
      <div className="hd"><b>{l.title}</b>{l.sub.map((t) => <span key={t}>{t}</span>)}</div>
      <dl>
        {l.medios.map(([n, m]) => <div className="ln" key={n}><dt>{n} <small>({m.pedidos})</small></dt><dd>{money(m.total)}</dd></div>)}
        <div className="ln tot"><dt>Total <small>({l.total.pedidos})</small></dt><dd>{money(l.total.ventas)}</dd></div>
        {l.notas.map(([n, c, v]) => <div className="ln minor" key={n}><dt>{n}{c ? ` (${c})` : ''}</dt><dd>{v}</dd></div>)}
      </dl>
    </div>
  )
}

/** Versión para la impresora del mostrador (72 mm, blanco y negro). */
function PrintReceipt({ rep, hoy }) {
  const l = receiptLines(rep, hoy)
  return (
    <div className="print-ticket" aria-hidden="true">
      <p>FINO - {l.title.toUpperCase()}</p>
      {l.sub.map((t) => <p key={t}>{t}</p>)}
      <p>--------------------------------</p>
      {l.medios.map(([n, m]) => <p key={n}>{n} ({m.pedidos}): {money(m.total)}</p>)}
      <p>--------------------------------</p>
      <p>TOTAL ({l.total.pedidos}): {money(l.total.ventas)}</p>
      <p>--------------------------------</p>
      {l.notas.map(([n, c, v]) => <p key={n}>{n}{c ? ` (${c})` : ''}: {v}</p>)}
    </div>
  )
}

// Las horas en el orden de la jornada: de 6 a 5 de la mañana siguiente.
const HORAS = Array.from({ length: 24 }, (_, i) => (i + 6) % 24)

function Charts({ rep }) {
  const [vista, setVista] = useState('hora')
  const porDia = rep.dias > 1 && rep.dias <= 62
  const v = porDia ? vista : 'hora'
  const bars = useMemo(() => {
    if (v === 'dia') return rep.porDia.map((d) => ({ key: d.fecha, label: String(partes(d.fecha).d), value: d.pedidos, title: `${diaLargo(d.fecha, d.fecha)}: ${d.pedidos} pedidos, ${money(d.total)}` }))
    const conVentas = HORAS.filter((h) => rep.porHora[h].pedidos > 0)
    if (!conVentas.length) return []
    const from = HORAS.indexOf(conVentas[0])
    const to = HORAS.indexOf(conVentas.at(-1))
    return HORAS.slice(from, Math.max(to, from + 5) + 1).map((h) => ({ key: h, label: String(h).padStart(2, '0'), value: rep.porHora[h].pedidos, title: `${h} h: ${rep.porHora[h].pedidos} pedidos` }))
  }, [rep, v])
  const max = Math.max(1, ...bars.map((b) => b.value))
  return (
    <div className="adm-chart">
      <div className="adm-chart-hd">
        <h2>{v === 'dia' ? 'Pedidos por día' : rep.dias > 1 ? `Pedidos por hora, sumando los ${rep.dias} días` : 'Pedidos por hora'}</h2>
        {porDia && (
          <div className="adm-seg" role="group" aria-label="Ver">
            <button type="button" aria-pressed={v === 'hora'} onClick={() => setVista('hora')}>Por hora</button>
            <button type="button" aria-pressed={v === 'dia'} onClick={() => setVista('dia')}>Por día</button>
          </div>
        )}
      </div>
      {bars.length === 0
        ? <p className="adm-chart-empty">{rep.dias === 1 ? 'Todavía no hay ventas en esta jornada.' : 'No hubo ventas en este período.'}</p>
        : (
          <ol className="adm-bars" data-many={bars.length > 16 || undefined}>
            {bars.map((b) => (
              <li key={b.key} title={b.title} aria-label={b.title} style={{ '--h': `${(b.value / max) * 100}%` }} data-peak={(b.value === max && b.value > 0) || undefined}>
                <i />
                {b.value > 0 && <b>{b.value}</b>}
                <span>{b.label}</span>
              </li>
            ))}
          </ol>
        )}
    </div>
  )
}

function Products({ productos }) {
  const [all, setAll] = useState(false)
  const list = all ? productos : productos.slice(0, 5)
  return (
    <div className="adm-rank">
      <h2>Lo más vendido</h2>
      {productos.length === 0
        ? <p className="adm-chart-empty">Sin ventas todavía.</p>
        : (
          <ol>
            {list.map((p, i) => (
              <li key={p.nombre}><span className="n">{i + 1}</span><b>{p.nombre}</b><span className="u">{p.unidades} u</span><span className="m">{money(p.total)}</span></li>
            ))}
          </ol>
        )}
      {productos.length > 5 && <button type="button" className="adm-more" onClick={() => setAll((x) => !x)}>{all ? 'Ver solo los 5 primeros' : `Ver los ${productos.length}`}</button>}
    </div>
  )
}

function Facts({ rep }) {
  const { ventas, ticketPromedio } = rep.resumen
  const ant = rep.anterior
  const contra = rep.dias === 1 ? `contra el ${DIAS[diaSemana(ant.desde)]} pasado` : `contra los ${rep.dias} días anteriores`
  let cmp = null
  if (ant.ventas > 0) {
    const pct = Math.round(((ventas - ant.ventas) / ant.ventas) * 100)
    cmp = <><b className={pct >= 0 ? 'up' : 'down'}>{pct > 0 ? '+' : ''}{pct} %</b>{contra} ({money(ant.ventas)})</>
  } else {
    cmp = <><b>Sin dato</b>{contra} no hubo ventas para comparar</>
  }
  return (
    <div className="adm-facts">
      <div className="fact"><b>{money(ticketPromedio)}</b>Ticket promedio</div>
      <div className="fact">{cmp}</div>
    </div>
  )
}
