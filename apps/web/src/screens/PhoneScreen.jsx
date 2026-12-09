import { useState } from 'react'
import { useAuth } from '../state/auth.jsx'

/** Último paso de las cuentas creadas con Google: el local necesita un teléfono para avisar. */
export function PhoneScreen({ onDone }) {
  const { user, savePhone } = useAuth()
  const [telefono, setTelefono] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try {
      await savePhone(telefono)
      onDone?.()
    } catch (err) {
      setError(err.code === 'validacion' ? 'Ingresá un teléfono con código de área (mínimo 8 números).' : err.message)
    } finally {
      setBusy(false)
    }
  }

  const nombre = user?.nombre?.split(' ')[0]
  return (
    <section className="card">
      <h1 className="h-sm">{nombre ? `¡Hola, ${nombre}!` : 'Último paso'}</h1>
      <p className="hint">Dejanos tu teléfono así el local te puede avisar si pasa algo con tu pedido.</p>
      <form className="form" onSubmit={submit} noValidate>
        <label className="field" htmlFor="telefono">
          <span>Teléfono</span>
          <input id="telefono" type="tel" inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} autoComplete="tel" placeholder="11 5432 8817" aria-invalid={!!error} aria-describedby={error ? 'telefono-err' : undefined} required autoFocus />
          {error && <span className="err" id="telefono-err">{error}</span>}
        </label>
        <button className="btn block" type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar y seguir'}</button>
      </form>
    </section>
  )
}
