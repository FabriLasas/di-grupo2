import { formatPrice } from '@fino/shared'

const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 })

/** Interruptor accesible (role="switch"). */
export function Switch({ checked, onChange, label, tone = 'ok', disabled }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled}
      className={`sw${tone === 'warn' ? ' warn' : ''}`} onClick={() => onChange(!checked)} />
  )
}

/** Fila con título, explicación e interruptor. */
export function ToggleRow({ title, help, checked, onChange, tone }) {
  return (
    <div className="tg">
      <div><b>{title}</b>{help && <small>{help}</small>}</div>
      <Switch checked={checked} onChange={onChange} label={title} tone={tone} />
    </div>
  )
}

/** Campo de pesos enteros: muestra "9.500" y guarda 9500. Vacío = null. */
export function MoneyInput({ value, onChange, label, className = '' }) {
  return (
    <span className={`money-in ${className}`}>
      <span aria-hidden="true">$</span>
      <input inputMode="numeric" aria-label={label} value={value == null ? '' : nf.format(value)}
        onChange={(e) => { const d = e.target.value.replace(/\D/g, '').slice(0, 8); onChange(d === '' ? null : Number(d)) }} />
    </span>
  )
}

export const money = formatPrice
