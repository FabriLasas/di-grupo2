import { useEffect, useState } from 'react'
import * as api from '../api/endpoints.js'

const ROL = { staff: 'Personal', admin: 'Admin' }
const first = (n) => n.split(' ')[0]

function RolPicker({ value, onChange, disabled, name }) {
  return (
    <span className="seg" role="group" aria-label={`Rol de ${name}`}>
      {Object.entries(ROL).map(([k, label]) => (
        <button key={k} type="button" aria-pressed={value === k} disabled={disabled} onClick={() => value !== k && onChange(k)}>{label}</button>
      ))}
    </span>
  )
}

function Row({ u, me, busy, run }) {
  const [mode, setMode] = useState(null) // 'baja' | 'clave'
  const [pass, setPass] = useState('')
  const self = u.id === me.id
  const close = () => { setMode(null); setPass('') }
  return (
    <li className={u.activo ? '' : 'off'}>
      <div className="who">
        <b>{u.nombre}{self && <span className="you">Vos</span>}{!u.activo && <span className="gone">Dado de baja</span>}</b>
        <small>{u.email}{u.telefono ? `, ${u.telefono}` : ''}</small>
      </div>
      {u.activo
        ? <RolPicker name={u.nombre} value={u.rol} disabled={busy || self} onChange={(rol) => run(() => api.patchUser(u.id, { rol }), rol === 'admin' ? `${first(u.nombre)} ahora puede administrar.` : `${first(u.nombre)} ya no administra.`)} />
        : <span />}
      <span className="acts">
        {!self && u.activo && !mode && <>
          <button type="button" className="linkish" onClick={() => setMode('clave')}>Clave nueva</button>
          <button type="button" className="linkish danger" onClick={() => setMode('baja')}>Dar de baja</button>
        </>}
        {!self && !u.activo && <button type="button" className="linkish" disabled={busy} onClick={() => run(() => api.patchUser(u.id, { activo: true }), `${first(u.nombre)} puede volver a entrar.`)}>Reactivar</button>}
      </span>
      {mode === 'baja' && (
        <div className="confirm-row" role="alert">
          <p>¿Dar de baja a {u.nombre}? Se le cierra la sesión en todos lados y no puede volver a entrar. El historial de sus pedidos queda.</p>
          <button type="button" className="big-btn b-ghost" onClick={close}>Cancelar</button>
          <button type="button" className="big-btn b-danger" disabled={busy} onClick={() => run(() => api.patchUser(u.id, { activo: false }), `${first(u.nombre)} fue dado de baja.`).then(close)}>Dar de baja</button>
        </div>
      )}
      {mode === 'clave' && (
        <form className="confirm-row" onSubmit={(e) => { e.preventDefault(); if (pass.length >= 8) run(() => api.setUserPassword(u.id, pass), `Clave nueva para ${first(u.nombre)}. Se le cerraron las sesiones abiertas.`).then(close) }}>
          <label className="field">Clave nueva para {first(u.nombre)}<input type="password" autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} /></label>
          <button type="button" className="big-btn b-ghost" onClick={close}>Cancelar</button>
          <button type="submit" className="big-btn b-open" disabled={busy || pass.length < 8}>Guardar clave</button>
          <small>Mínimo 8 caracteres. Dásela en persona, no por chat.</small>
        </form>
      )}
    </li>
  )
}

const EMPTY = { nombre: '', email: '', telefono: '', password: '', rol: 'staff' }

export function StaffAdmin({ me, onToast }) {
  const [users, setUsers] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [formErr, setFormErr] = useState(null)
  const [mine, setMine] = useState({ actual: '', nueva: '' })
  const [mineErr, setMineErr] = useState(null)

  const load = () => api.adminUsers().then((r) => { setUsers(r.users); setError(null) }).catch((err) => setError(err.message))
  useEffect(() => { load() }, [])

  const run = async (fn, ok) => {
    setBusy(true)
    try { await fn(); await load(); onToast({ text: ok }); return true } catch (err) { onToast({ text: err.message, bad: true }); await load(); return false } finally { setBusy(false) }
  }

  const add = async (e) => {
    e.preventDefault()
    setFormErr(null)
    setBusy(true)
    try {
      await api.createUser({ ...form, nombre: form.nombre.trim(), email: form.email.trim(), telefono: form.telefono.trim() })
      onToast({ text: `${first(form.nombre.trim())} ya puede entrar con su email y la clave que le pusiste.` })
      setForm(EMPTY)
      await load()
    } catch (err) {
      setFormErr(err.code === 'validacion' ? 'Revisá los datos: nombre, email válido, teléfono de 8 números o más y clave de 8 caracteres o más.' : err.message)
    } finally { setBusy(false) }
  }

  const changeMine = async (e) => {
    e.preventDefault()
    setMineErr(null)
    if (mine.nueva.length < 8) { setMineErr('La clave nueva necesita 8 caracteres o más.'); return }
    setBusy(true)
    try {
      await api.changeMyPassword(mine.actual, mine.nueva)
      setMine({ actual: '', nueva: '' })
      onToast({ text: 'Cambiaste tu clave. Se cerraron tus otras sesiones.' })
    } catch (err) { setMineErr(err.message) } finally { setBusy(false) }
  }

  if (error && !users) return <div className="adm-empty" role="alert"><p>{error}</p><button type="button" className="big-btn b-ghost" onClick={load}>Reintentar</button></div>
  if (!users) return <div className="adm-empty" aria-busy="true">Cargando el personal…</div>

  const f = (k) => ({ value: form[k], onChange: (e) => setForm({ ...form, [k]: e.target.value }) })
  const activos = users.filter((u) => u.activo).length

  return (
    <div className="adm-one">
      <section className="adm-sheet adm-panel" aria-label="Personal">
        <header className="adm-head"><div><p className="crumb">{activos} {activos === 1 ? 'persona puede' : 'personas pueden'} entrar a esta app.</p><h1>Personal</h1></div></header>
        <ul className="adm-people" aria-label="Personas del local">
          {users.map((u) => <Row key={u.id} u={u} me={me} busy={busy} run={run} />)}
        </ul>
      </section>

      <aside className="adm-side">
        <form className="adm-box" onSubmit={add} aria-label="Agregar persona">
          <b>Agregar persona</b>
          <label className="field">Nombre<input autoComplete="off" {...f('nombre')} /></label>
          <label className="field">Email<input type="email" autoComplete="off" {...f('email')} /></label>
          <label className="field">Teléfono<input inputMode="tel" autoComplete="off" {...f('telefono')} /></label>
          <label className="field">Clave inicial<input type="password" autoComplete="new-password" {...f('password')} /></label>
          <div className="field"><span>Rol</span><RolPicker name="la persona nueva" value={form.rol} onChange={(rol) => setForm({ ...form, rol })} /></div>
          <small>Admin ve esta pestaña: menú, horario y personal.</small>
          {formErr && <p className="form-err" role="alert">{formErr}</p>}
          <button type="submit" className="big-btn b-open" disabled={busy || !form.nombre.trim() || !form.email.trim() || !form.telefono.trim() || form.password.length < 8}>Agregar</button>
        </form>

        <form className="adm-box" onSubmit={changeMine} aria-label="Cambiar mi clave">
          <b>Cambiar mi clave</b>
          <label className="field">Clave actual<input type="password" autoComplete="current-password" value={mine.actual} onChange={(e) => setMine({ ...mine, actual: e.target.value })} /></label>
          <label className="field">Clave nueva<input type="password" autoComplete="new-password" value={mine.nueva} onChange={(e) => setMine({ ...mine, nueva: e.target.value })} /></label>
          {mineErr && <p className="form-err" role="alert">{mineErr}</p>}
          <button type="submit" className="big-btn b-ghost" disabled={busy || !mine.actual || !mine.nueva}>Cambiar mi clave</button>
        </form>
      </aside>
    </div>
  )
}
