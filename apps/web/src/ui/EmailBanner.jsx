import { useState } from 'react'
import { useLocation } from 'react-router'
import { useAuth } from '../state/auth.jsx'
import { resendVerification } from '../api/endpoints.js'

/** Botón "Reenviar email" con su propio estado. */
export function ResendButton({ className = 'banner-btn' }) {
  const [state, setState] = useState('idle')
  const [msg, setMsg] = useState(null)
  const send = async () => {
    setState('sending'); setMsg(null)
    try {
      await resendVerification()
      setState('sent')
    } catch (err) {
      setMsg(err.message)
      setState('idle')
    }
  }
  if (state === 'sent') return <span className="banner-ok" role="status">¡Enviado! Revisá tu email.</span>
  return (
    <>
      <button type="button" className={className} onClick={send} disabled={state === 'sending'}>{state === 'sending' ? 'Enviando…' : 'Reenviar email'}</button>
      {msg && <span className="banner-err" role="alert">{msg}</span>}
    </>
  )
}

/** Aviso arriba de la página mientras la cuenta con clave no confirmó el email. */
export function EmailBanner() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  if (!user || user.emailVerificado || pathname === '/verificar') return null
  return (
    <div className="email-banner">
      <p>Confirmá tu email: te mandamos un link a <b>{user.email}</b>.</p>
      <ResendButton />
    </div>
  )
}
