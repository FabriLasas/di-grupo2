import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAuth } from '../state/auth.jsx'
import { forgotPassword } from '../api/endpoints.js'
import { readLinkToken } from '../lib/linkToken.js'

/** /recuperar: sin token pide el email; con el token del link, la clave nueva. */
export function RecoverScreen() {
  const location = useLocation()
  const [token] = useState(() => readLinkToken(location))
  return token ? <NewPassword token={token} /> : <AskEmail />
}

function AskEmail() {
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    try {
      await forgotPassword(email)
      setSent(true)
    } catch (err) {
      setMsg(err.code === 'validacion' ? 'Revisá el email.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  if (sent) {
    return (
      <section className="card">
        <h1 className="h-sm">Revisá tu email</h1>
        <p className="hint">Si hay una cuenta con <b>{email}</b>, te mandamos un link para elegir una clave nueva. Vence en 1 hora. Si no aparece, mirá en spam.</p>
        <Link className="btn block ghost" to="/ingresar">Volver a ingresar</Link>
      </section>
    )
  }
  return (
    <section className="card">
      <h1 className="h-sm">Recuperar clave</h1>
      <p className="hint">Te mandamos un link a tu email para que elijas una clave nueva.</p>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field" htmlFor="email">
          <span>Email</span>
          <input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required autoFocus />
        </label>
        {msg && <p className="form-err" role="alert">{msg}</p>}
        <button className="btn block" type="submit" disabled={busy}>{busy ? 'Enviando…' : 'Mandame el link'}</button>
      </form>
    </section>
  )
}

function NewPassword({ token }) {
  const { resetPassword } = useAuth()
  const nav = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState(null)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null); setMsg(null)
    try {
      await resetPassword(token, password)
      nav('/', { replace: true })
    } catch (err) {
      if (err.code === 'validacion') setError('Usá al menos 8 caracteres.')
      else setMsg(err.code === 'link_invalido' ? 'El link venció (dura 1 hora) o ya se usó. Pedí uno nuevo.' : err.message)
      setBusy(false)
    }
  }

  return (
    <section className="card">
      <h1 className="h-sm">Elegí tu clave nueva</h1>
      <p className="hint">Al guardarla se cierra la sesión en todos los dispositivos donde estabas.</p>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field" htmlFor="password">
          <span>Clave nueva</span>
          <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" aria-invalid={!!error} aria-describedby={error ? 'password-err' : undefined} required autoFocus />
          {error && <span className="err" id="password-err">{error}</span>}
        </label>
        {msg && <p className="form-err" role="alert">{msg} <Link to="/recuperar" reloadDocument>Pedir otro link</Link></p>}
        <button className="btn block" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar y entrar'}</button>
      </form>
    </section>
  )
}
