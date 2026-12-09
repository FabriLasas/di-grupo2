import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../state/auth.jsx'
import * as api from '../api/endpoints.js'
import { InstallApp } from '../ui/InstallApp.jsx'

/** Mi cuenta: corregir datos, cambiar (o crear) la clave, descargar los datos y eliminar la cuenta. */
export function AccountScreen() {
  const { user } = useAuth()
  return (
    <section className="card account">
      <h1 className="h-sm">Mi cuenta</h1>
      <ProfileForm user={user} />
      <PasswordSection user={user} />
      <InstallApp />
      <section className="acc-block" aria-labelledby="acc-datos">
        <h2 id="acc-datos">Tus datos personales</h2>
        <p className="hint">Un archivo con todo lo que guardamos de vos: tu cuenta y tus pedidos.</p>
        <a className="btn ghost block" href="/api/auth/me/export" download="fino-mis-datos.json">Descargar mis datos</a>
        <p className="hint">Cómo los usamos: <Link to="/privacidad">Privacidad y cookies</Link>.</p>
      </section>
      <DeleteAccount />
    </section>
  )
}

function ProfileForm({ user }) {
  const { updateProfile } = useAuth()
  const [nombre, setNombre] = useState(user.nombre)
  const [telefono, setTelefono] = useState(user.telefono ?? '')
  const [errors, setErrors] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const changed = nombre.trim() !== user.nombre || telefono.trim() !== (user.telefono ?? '')

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (nombre.trim().length < 2) errs.nombre = 'Poné tu nombre (al menos 2 letras).'
    if (telefono.replace(/\D/g, '').length < 8) errs.telefono = 'Ingresá un teléfono con código de área (mínimo 8 números).'
    setErrors(errs); setMsg(null)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      const body = {}
      if (nombre.trim() !== user.nombre) body.nombre = nombre.trim()
      if (telefono.trim() !== (user.telefono ?? '')) body.telefono = telefono.trim()
      const u = await updateProfile(body)
      setNombre(u.nombre); setTelefono(u.telefono)
      setMsg({ ok: true, text: 'Guardamos tus datos.' })
    } catch (err) {
      setMsg({ ok: false, text: err.code === 'validacion' ? 'Revisá el nombre y el teléfono.' : err.message })
    } finally { setBusy(false) }
  }

  return (
    <form className="form acc-block" onSubmit={submit} noValidate aria-labelledby="acc-perfil">
      <h2 id="acc-perfil">Tus datos</h2>
      <label className="field" htmlFor="acc-nombre">
        <span>Nombre</span>
        <input id="acc-nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} autoComplete="name" maxLength={60} aria-invalid={!!errors.nombre} aria-describedby={errors.nombre ? 'acc-nombre-err' : undefined} />
        {errors.nombre && <span className="err" id="acc-nombre-err">{errors.nombre}</span>}
      </label>
      <label className="field" htmlFor="acc-tel">
        <span>Teléfono</span>
        <input id="acc-tel" type="tel" inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} autoComplete="tel" maxLength={20} aria-invalid={!!errors.telefono} aria-describedby={errors.telefono ? 'acc-tel-err' : undefined} />
        {errors.telefono && <span className="err" id="acc-tel-err">{errors.telefono}</span>}
      </label>
      <div className="field">
        <span>Email</span>
        <p className="acc-email">{user.email} {user.emailVerificado ? <em className="ok-text">Confirmado</em> : <em className="acc-pend">Sin confirmar</em>}</p>
      </div>
      {msg && <p className={msg.ok ? 'acc-ok' : 'form-err'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
      <button className="btn block" type="submit" disabled={busy || !changed}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
    </form>
  )
}

function PasswordSection({ user }) {
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  if (user.tieneClave) return <PasswordForm />

  // Cuenta creada con Google: no tiene clave. Se crea con el mismo link de "olvidé mi clave".
  const sendLink = async () => {
    setBusy(true); setError(null)
    try { await api.forgotPassword(user.email); setSent(true) } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  return (
    <section className="acc-block" aria-labelledby="acc-clave">
      <h2 id="acc-clave">Tu clave</h2>
      <p className="hint">Entrás con Google. Si querés poder entrar también con tu email y una clave, te mandamos un link para crearla.</p>
      {sent
        ? <p className="acc-ok" role="status">Te mandamos el link a {user.email}. Si no lo ves, revisá spam.</p>
        : <button className="btn ghost block" type="button" onClick={sendLink} disabled={busy}>{busy ? 'Mandando…' : 'Mandarme el link'}</button>}
      {error && <p className="form-err" role="alert">{error}</p>}
    </section>
  )
}

function PasswordForm() {
  const { changePassword } = useAuth()
  const [actual, setActual] = useState('')
  const [nueva, setNueva] = useState('')
  const [show, setShow] = useState(false)
  const [errors, setErrors] = useState({})
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    const errs = {}
    if (!actual) errs.actual = 'Poné tu clave actual.'
    if (nueva.length < 8) errs.nueva = 'La clave nueva tiene que tener al menos 8 caracteres.'
    else if (nueva === actual) errs.nueva = 'La clave nueva tiene que ser distinta de la actual.'
    setErrors(errs); setMsg(null)
    if (Object.keys(errs).length) return
    setBusy(true)
    try {
      await changePassword(actual, nueva)
      setActual(''); setNueva('')
      setMsg({ ok: true, text: 'Cambiaste tu clave. Cerramos tu sesión en los otros dispositivos.' })
    } catch (err) {
      if (err.code === 'clave_incorrecta') setErrors({ actual: 'La clave actual no es correcta.' })
      else setMsg({ ok: false, text: err.message })
    } finally { setBusy(false) }
  }

  return (
    <form className="form acc-block" onSubmit={submit} noValidate aria-labelledby="acc-clave">
      <h2 id="acc-clave">Tu clave</h2>
      <label className="field" htmlFor="acc-actual">
        <span>Clave actual</span>
        <input id="acc-actual" type={show ? 'text' : 'password'} value={actual} onChange={(e) => setActual(e.target.value)} autoComplete="current-password" aria-invalid={!!errors.actual} aria-describedby={errors.actual ? 'acc-actual-err' : undefined} />
        {errors.actual && <span className="err" id="acc-actual-err">{errors.actual}</span>}
      </label>
      <label className="field" htmlFor="acc-nueva">
        <span id="acc-nueva-l">Clave nueva</span>
        <input id="acc-nueva" aria-labelledby="acc-nueva-l" type={show ? 'text' : 'password'} value={nueva} onChange={(e) => setNueva(e.target.value)} autoComplete="new-password" aria-invalid={!!errors.nueva} aria-describedby={errors.nueva ? 'acc-nueva-err' : 'acc-nueva-hint'} />
        {errors.nueva ? <span className="err" id="acc-nueva-err">{errors.nueva}</span> : <span className="hint acc-note" id="acc-nueva-hint">Al menos 8 caracteres.</span>}
      </label>
      <label className="acc-show"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Mostrar las claves</label>
      {msg && <p className={msg.ok ? 'acc-ok' : 'form-err'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
      <button className="btn block" type="submit" disabled={busy}>{busy ? 'Cambiando…' : 'Cambiar clave'}</button>
    </form>
  )
}

/** Zona para borrar la cuenta: pide confirmación antes de llamar a la API. */
function DeleteAccount() {
  const { deleteAccount } = useAuth()
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null)

  const go = async () => {
    setBusy(true); setMsg(null)
    try {
      await deleteAccount() // RequireAuth manda al menú
    } catch (err) {
      setMsg(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="danger-zone">
      {!confirm
        ? <button type="button" className="link-btn" onClick={() => setConfirm(true)}>Eliminar mi cuenta</button>
        : (
          <div role="group" aria-label="Confirmar eliminación de la cuenta">
            <p>Se borran tu nombre, email y teléfono y se cierra tu sesión en todos los dispositivos. No se puede deshacer.</p>
            <div className="o-act">
              <button type="button" className="btn ghost" onClick={() => { setConfirm(false); setMsg(null) }} disabled={busy}>Cancelar</button>
              <button type="button" className="btn danger" onClick={go} disabled={busy}>{busy ? 'Eliminando…' : 'Sí, eliminar'}</button>
            </div>
          </div>
        )}
      {msg && <p className="form-err" role="alert">{msg}</p>}
    </div>
  )
}
