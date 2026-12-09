import { useEffect, useState } from 'react'
import * as api from '../api/endpoints.js'
import { useAuth } from '../state/auth.jsx'
import { currentSubscription, enablePush, iosNeedsInstall, pushSupported } from '../lib/push.js'

/**
 * "Avisame cuando esté listo": notificación en este celular aunque cierre la página.
 * Estados: cargando | ofrecer | activo | bloqueado | instalar (iPhone) | nada (sin soporte o sin claves).
 */
export function PushOptIn() {
  const { user } = useAuth()
  const [state, setState] = useState('cargando')
  const [key, setKey] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    ;(async () => {
      if (!pushSupported()) return iosNeedsInstall() ? 'instalar' : 'nada'
      const { publicKey } = await api.pushConfig()
      if (!publicKey) return 'nada'
      if (alive) setKey(publicKey)
      if (Notification.permission === 'denied') return 'bloqueado'
      const sub = Notification.permission === 'granted' ? await currentSubscription() : null
      if (!sub) return 'ofrecer'
      // Ya estaba suscripto: se vuelve a registrar por si el server la había borrado o era de otra cuenta.
      const { endpoint, keys } = sub.toJSON()
      await api.pushSubscribe({ endpoint, keys }).catch(() => {})
      return 'activo'
    })().then((s) => alive && setState(s)).catch(() => alive && setState('nada'))
    return () => { alive = false }
  }, [])

  const enable = async () => {
    setBusy(true); setError(null)
    try {
      const r = await enablePush(key)
      setState(r === 'on' ? 'activo' : r === 'denied' ? 'bloqueado' : 'ofrecer')
    } catch {
      setError('No pudimos activar los avisos en este navegador. Te avisamos por email.')
    } finally { setBusy(false) }
  }

  const mail = user?.emailVerificado
    ? 'También te avisamos por email.'
    : 'Confirmá tu email para que también te avisemos por ahí.'

  if (state === 'cargando') return null
  return (
    <div className="push-optin">
      {state === 'ofrecer' && <>
        <button className="btn block" type="button" onClick={enable} disabled={busy}>{busy ? 'Activando…' : 'Avisame cuando esté listo'}</button>
        <p className="hint">Te mandamos una notificación a este celular, aunque cierres la página.</p>
      </>}
      {state === 'activo' && <p className="push-on" role="status"><i aria-hidden="true">✓</i> Te avisamos en este celular cuando esté listo.</p>}
      {state === 'bloqueado' && <p className="hint">Las notificaciones de FINO están bloqueadas en este navegador. Podés activarlas desde la configuración del sitio.</p>}
      {state === 'instalar' && <p className="hint">Para recibir el aviso en el iPhone: tocá Compartir, después "Agregar a inicio", y abrí FINO desde ahí.</p>}
      {error && <p className="form-err" role="alert">{error}</p>}
      <p className="hint">{mail}</p>
    </div>
  )
}
