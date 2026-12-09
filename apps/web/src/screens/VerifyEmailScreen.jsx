import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useAuth } from '../state/auth.jsx'
import { readLinkToken, oncePerToken } from '../lib/linkToken.js'
import { ResendButton } from '../ui/EmailBanner.jsx'

/** Destino del link "Confirmar email". */
export function VerifyEmailScreen() {
  const { verifyEmail, user } = useAuth()
  const location = useLocation()
  const [token] = useState(() => readLinkToken(location))
  const [state, setState] = useState(token ? 'cargando' : 'error')

  useEffect(() => {
    if (!token) return
    let alive = true
    oncePerToken(token, verifyEmail)
      .then(() => alive && setState('ok'))
      .catch(() => alive && setState('error'))
    return () => { alive = false }
  }, [token, verifyEmail])

  if (state === 'cargando') return <section className="card center" aria-busy="true"><p className="lead">Confirmando tu email…</p></section>
  if (state === 'ok') {
    return (
      <section className="card center">
        <h1 className="h-sm">¡Email confirmado!</h1>
        <p className="hint">Listo, ya sabemos que ese email es tuyo.</p>
        <Link className="btn block" to="/">Ver el menú</Link>
      </section>
    )
  }
  return (
    <section className="card center">
      <h1 className="h-sm">El link no sirve</h1>
      <p className="hint">Venció (dura 48 horas) o ya lo usaste.{user && !user.emailVerificado ? ' Te podemos mandar uno nuevo.' : ''}</p>
      {user && !user.emailVerificado ? <ResendButton className="btn block" /> : <Link className="btn block" to="/">Ver el menú</Link>}
    </section>
  )
}
