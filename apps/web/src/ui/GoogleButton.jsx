import { useEffect, useRef, useState } from 'react'
import * as api from '../api/endpoints.js'

const GSI_SRC = 'https://accounts.google.com/gsi/client'
let gsiLoading = null

/** Carga una sola vez la librería oficial "Sign in with Google". */
function loadGsi() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google)
  gsiLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = GSI_SRC
    s.async = true
    s.onload = () => resolve(window.google)
    s.onerror = () => { gsiLoading = null; reject(new Error('gsi')) }
    document.head.appendChild(s)
  })
  return gsiLoading
}

/**
 * Botón oficial "Continuar con Google". No se muestra si la API no tiene GOOGLE_CLIENT_ID.
 * @param {{onCredential: (credential: string) => void, text?: 'continue_with' | 'signup_with' | 'signin_with'}} props
 */
export function GoogleButton({ onCredential, text = 'continue_with' }) {
  const [clientId, setClientId] = useState(null)
  const slot = useRef(null)
  const handler = useRef(onCredential)
  handler.current = onCredential

  useEffect(() => {
    let alive = true
    api.authConfig().then((r) => alive && setClientId(r?.googleClientId ?? null)).catch(() => {})
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!clientId) return
    let alive = true
    loadGsi().then((google) => {
      if (!alive || !slot.current) return
      google.accounts.id.initialize({ client_id: clientId, callback: (r) => handler.current(r.credential), cancel_on_tap_outside: true })
      slot.current.replaceChildren()
      google.accounts.id.renderButton(slot.current, {
        type: 'standard', theme: 'outline', size: 'large', shape: 'pill', text, logo_alignment: 'center', locale: 'es-419',
        width: Math.min(400, Math.max(200, Math.round(slot.current.getBoundingClientRect().width) || 320)),
      })
    }).catch(() => {})
    return () => { alive = false }
  }, [clientId, text])

  if (!clientId) return null
  return (
    <div className="google">
      <div className="google-slot" ref={slot} data-testid="google-button" />
      <div className="or" aria-hidden="true"><span>o con tu email</span></div>
    </div>
  )
}
