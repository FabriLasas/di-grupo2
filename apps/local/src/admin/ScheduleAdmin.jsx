import { useEffect, useState } from 'react'
import * as api from '../api/endpoints.js'
import { ToggleRow } from './controls.jsx'

// La semana arranca el lunes; en la base el domingo es "0".
const DAYS = [['1', 'Lunes'], ['2', 'Martes'], ['3', 'Miércoles'], ['4', 'Jueves'], ['5', 'Viernes'], ['6', 'Sábado'], ['0', 'Domingo']]
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/

const toDraft = (s) => ({ abierto: s.abierto, demoraBaseMin: s.demoraBaseMin, horario: Object.fromEntries(DAYS.map(([d]) => [d, (s.horario?.[d] ?? []).map(([a, b]) => [a, b])])) })
const crossesMidnight = ([a, b]) => HHMM.test(a) && HHMM.test(b) && b <= a

export function ScheduleAdmin({ onToast }) {
  const [saved, setSaved] = useState(null)
  const [draft, setDraft] = useState(null)
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const load = () => api.adminStore().then((s) => { const d = toDraft(s); setSaved(d); setDraft(d); setError(null) }).catch((err) => setError(err.message))
  useEffect(() => { load() }, [])

  if (error && !draft) return <div className="adm-empty" role="alert"><p>{error}</p><button type="button" className="big-btn b-ghost" onClick={load}>Reintentar</button></div>
  if (!draft) return <div className="adm-empty" aria-busy="true">Cargando el horario…</div>

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const setDay = (d, slots) => setDraft({ ...draft, horario: { ...draft.horario, [d]: slots } })
  const bad = DAYS.find(([d]) => draft.horario[d].some(([a, b]) => !HHMM.test(a) || !HHMM.test(b)))

  const copyToAll = (d) => setDraft({ ...draft, horario: Object.fromEntries(DAYS.map(([k]) => [k, draft.horario[d].map(([a, b]) => [a, b])])) })

  const save = async () => {
    if (bad) return
    setSaving(true)
    try {
      await api.patchAdminStore(draft)
      setSaved(draft)
      onToast({ text: 'Horario guardado. La web ya lo usa.' })
    } catch (err) { onToast({ text: err.message, bad: true }) } finally { setSaving(false) }
  }

  return (
    <div className="adm-one">
      <section className="adm-sheet adm-panel" aria-label="Horario">
        <header className="adm-head"><div><p className="crumb">Fuera de estas franjas la web muestra el menú pero no deja pedir.</p><h1>Horario</h1></div></header>
        <ul className="adm-days" aria-label="Días de la semana">
          {DAYS.map(([d, name]) => {
            const slots = draft.horario[d]
            return (
              <li key={d}>
                <b className="day">{name}</b>
                <div className="slots">
                  {!slots.length && <span className="closed">Cerrado</span>}
                  {slots.map(([a, b], i) => (
                    <span className="slot" key={i}>
                      <input type="time" aria-label={`${name}, abre`} value={a} onChange={(e) => setDay(d, slots.map((s, j) => (j === i ? [e.target.value, s[1]] : s)))} />
                      <span>a</span>
                      <input type="time" aria-label={`${name}, cierra`} value={b} onChange={(e) => setDay(d, slots.map((s, j) => (j === i ? [s[0], e.target.value] : s)))} />
                      {crossesMidnight([a, b]) && <small>del día siguiente</small>}
                      <button type="button" className="x" aria-label={`Quitar franja de ${name}`} onClick={() => setDay(d, slots.filter((_, j) => j !== i))}>✕</button>
                    </span>
                  ))}
                </div>
                <span className="day-acts">
                  {slots.length < 4 && <button type="button" className="linkish" onClick={() => setDay(d, [...slots, slots.length ? ['12:00', '15:00'] : ['20:00', '00:30']])}>+ Franja</button>}
                  {slots.length > 0 && <button type="button" className="linkish" onClick={() => copyToAll(d)}>Copiar a todos</button>}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      <aside className="adm-side">
        <div className="toggles">
          <ToggleRow title="Tomar pedidos" help="Apagado, la web no toma pedidos aunque sea horario (vacaciones, feriados)." checked={draft.abierto} onChange={(abierto) => setDraft({ ...draft, abierto })} />
        </div>
        <div className="adm-box">
          <b>Demora base</b>
          <small>Lo que tarda un pedido con la cocina vacía. Con más pedidos en cocina, la demora que ve el cliente sube sola.</small>
          <div className="fine">
            <button type="button" className="icon" aria-label="Menos minutos" disabled={draft.demoraBaseMin <= 0} onClick={() => setDraft({ ...draft, demoraBaseMin: Math.max(0, draft.demoraBaseMin - 5) })}>−</button>
            <span aria-live="polite">{draft.demoraBaseMin} min</span>
            <button type="button" className="icon" aria-label="Más minutos" disabled={draft.demoraBaseMin >= 60} onClick={() => setDraft({ ...draft, demoraBaseMin: Math.min(60, draft.demoraBaseMin + 5) })}>+</button>
          </div>
        </div>
        {bad && <p className="form-err" role="alert">Completá las horas del {bad[1].toLowerCase()}.</p>}
        <div className="adm-save col">
          <button type="button" className="big-btn b-open" disabled={!dirty || saving || !!bad} onClick={save}>{saving ? 'Guardando…' : 'Guardar horario'}</button>
          <button type="button" className="big-btn b-ghost" disabled={!dirty || saving} onClick={() => setDraft(saved)}>Descartar</button>
        </div>
      </aside>
    </div>
  )
}
