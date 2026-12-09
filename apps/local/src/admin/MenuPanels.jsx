import { useState } from 'react'
import * as api from '../api/endpoints.js'
import { MoneyInput, Switch } from './controls.jsx'

/** Texto que se guarda al salir del campo o con Enter (si cambió y no quedó vacío). */
function InlineText({ value, label, onCommit }) {
  const [v, setV] = useState(value)
  const [prev, setPrev] = useState(value)
  if (value !== prev) { setPrev(value); setV(value) }
  const commit = () => { const t = v.trim(); if (!t) { setV(value); return } if (t !== value) onCommit(t) }
  return <input aria-label={label} value={v} maxLength={60} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { setV(value); e.currentTarget.blur() } }} />
}

function useRun(reload, onToast) {
  const [busy, setBusy] = useState(false)
  const run = async (fn, ok) => {
    setBusy(true)
    try { await fn(); await reload(); if (ok) onToast({ text: ok }) } catch (err) { onToast({ text: err.message, bad: true }); await reload() } finally { setBusy(false) }
  }
  return [busy, run]
}

export function CategoriesPanel({ menu, reload, onToast }) {
  const [busy, run] = useRun(reload, onToast)
  const [nuevo, setNuevo] = useState('')
  const cats = menu.categorias

  const move = (i, dir) => run(async () => {
    const order = [...cats]
    ;[order[i], order[i + dir]] = [order[i + dir], order[i]]
    for (const [idx, c] of order.entries()) if (c.orden !== idx) await api.patchCategory(c.id, { orden: idx })
  }, 'Orden guardado.')

  const add = (e) => {
    e.preventDefault()
    const nombre = nuevo.trim()
    if (!nombre) return
    run(async () => { await api.createCategory({ nombre }); setNuevo('') }, `Creaste la categoría ${nombre}.`)
  }

  return (
    <section className="adm-sheet adm-panel" aria-label="Categorías">
      <header className="adm-head"><div><p className="crumb">El orden es el mismo que ve el cliente en la web.</p><h1>Categorías</h1></div></header>
      <ul className="adm-rows" aria-label="Lista de categorías">
        {cats.map((c, i) => (
          <li key={c.id} className={c.activa ? '' : 'off'}>
            <span className="ord">
              <button type="button" className="icon" aria-label={`Subir ${c.nombre}`} disabled={busy || i === 0} onClick={() => move(i, -1)}>↑</button>
              <button type="button" className="icon" aria-label={`Bajar ${c.nombre}`} disabled={busy || i === cats.length - 1} onClick={() => move(i, 1)}>↓</button>
            </span>
            <InlineText label={`Nombre de ${c.nombre}`} value={c.nombre} onCommit={(nombre) => run(() => api.patchCategory(c.id, { nombre }), `Ahora se llama ${nombre}.`)} />
            <span className="cnt">{c.productos.length} {c.productos.length === 1 ? 'producto' : 'productos'}</span>
            <span className="swl">En el menú <Switch label={`${c.nombre} en el menú`} checked={c.activa} disabled={busy} onChange={(activa) => run(() => api.patchCategory(c.id, { activa }), activa ? `${c.nombre} vuelve a verse en la web.` : `${c.nombre} ya no se ve en la web.`)} /></span>
          </li>
        ))}
      </ul>
      <form className="adm-add" onSubmit={add}>
        <label className="field">Categoría nueva<input value={nuevo} maxLength={60} placeholder="Postres" onChange={(e) => setNuevo(e.target.value)} /></label>
        <button type="submit" className="big-btn b-open" disabled={busy || !nuevo.trim()}>Agregar categoría</button>
      </form>
    </section>
  )
}

function ExtraPrice({ extra, onCommit }) {
  const [v, setV] = useState(extra.precio)
  const [prev, setPrev] = useState(extra.precio)
  if (extra.precio !== prev) { setPrev(extra.precio); setV(extra.precio) }
  return (
    <span onBlur={() => { if (v == null) setV(extra.precio); else if (v !== extra.precio) onCommit(v) }}>
      <MoneyInput label={`Precio de ${extra.nombre}`} value={v} onChange={setV} />
    </span>
  )
}

export function ExtrasPanel({ extras, reload, onToast }) {
  const [busy, run] = useRun(reload, onToast)
  const [nombre, setNombre] = useState('')
  const [precio, setPrecio] = useState(null)
  const add = (e) => {
    e.preventDefault()
    const n = nombre.trim()
    if (!n || precio == null) return
    run(async () => { await api.createExtra({ nombre: n, precio }); setNombre(''); setPrecio(null) }, `Agregaste ${n}.`)
  }
  return (
    <section className="adm-sheet adm-panel" aria-label="Extras">
      <header className="adm-head"><div><p className="crumb">Los extras (dips) se pueden sumar a cualquier producto.</p><h1>Extras</h1></div></header>
      <ul className="adm-rows" aria-label="Lista de extras">
        {extras.map((x) => (
          <li key={x.id} className={x.activo ? '' : 'off'}>
            <InlineText label={`Nombre de ${x.nombre}`} value={x.nombre} onCommit={(n) => run(() => api.patchExtra(x.id, { nombre: n }), `Ahora se llama ${n}.`)} />
            <ExtraPrice extra={x} onCommit={(p) => run(() => api.patchExtra(x.id, { precio: p }), `Precio de ${x.nombre} guardado.`)} />
            <span className="swl">Se ofrece <Switch label={`${x.nombre} se ofrece`} checked={x.activo} disabled={busy} onChange={(activo) => run(() => api.patchExtra(x.id, { activo }), activo ? `${x.nombre} vuelve a ofrecerse.` : `${x.nombre} ya no se ofrece.`)} /></span>
          </li>
        ))}
        {!extras.length && <li className="adm-none">Todavía no hay extras.</li>}
      </ul>
      <form className="adm-add" onSubmit={add}>
        <label className="field">Extra nuevo<input value={nombre} maxLength={60} placeholder="Dip Picante" onChange={(e) => setNombre(e.target.value)} /></label>
        <div className="field"><span>Precio</span><MoneyInput label="Precio del extra nuevo" value={precio} onChange={setPrecio} /></div>
        <button type="submit" className="big-btn b-open" disabled={busy || !nombre.trim() || precio == null}>Agregar extra</button>
      </form>
    </section>
  )
}
