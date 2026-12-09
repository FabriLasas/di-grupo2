import { useCallback, useEffect, useMemo, useState } from 'react'
import * as api from '../api/endpoints.js'
import { MoneyInput, ToggleRow, money } from './controls.jsx'
import { CategoriesPanel, ExtrasPanel } from './MenuPanels.jsx'

const norm = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
let tmp = 0

function toDraft(p) {
  return {
    nombre: p.nombre, descripcion: p.descripcion ?? '', categoriaId: p.categoriaId, precioBase: p.precioBase,
    sinTacc: p.sinTacc, agotado: p.agotado, activo: p.activo,
    variantes: p.variantes.map((v) => ({ key: v.id, id: v.id, nombre: v.nombre, precio: v.precio, activa: v.activa })),
  }
}
const emptyDraft = (categoriaId) => ({ nombre: '', descripcion: '', categoriaId, precioBase: null, sinTacc: false, agotado: false, activo: true, variantes: [] })
const activeSizes = (d) => d.variantes.filter((v) => v.activa)

function priceLabel(p) {
  const sizes = p.variantes.filter((v) => v.activa)
  if (!sizes.length) return p.precioBase == null ? 'sin precio' : money(p.precioBase)
  return `${sizes.length} ${sizes.length === 1 ? 'tamaño' : 'tamaños'}`
}

/** Qué está mal en el borrador, en palabras del usuario. null = se puede guardar. */
function problem(d) {
  if (!d.nombre.trim()) return 'Poné el nombre del producto.'
  const sizes = activeSizes(d)
  if (!sizes.length && d.precioBase == null) return 'Poné el precio, o agregá tamaños con su precio.'
  if (sizes.some((v) => !v.nombre.trim())) return 'Cada tamaño necesita un nombre (por ejemplo "Doble").'
  if (sizes.some((v) => v.precio == null)) return 'Falta el precio de algún tamaño.'
  return null
}

export function MenuAdmin({ onToast }) {
  const [menu, setMenu] = useState(null)
  const [error, setError] = useState(null)
  const [view, setView] = useState(null) // {kind:'product', id} | {kind:'new', categoriaId} | {kind:'categories'} | {kind:'extras'}
  const [draft, setDraft] = useState(null)
  const [q, setQ] = useState('')
  const [saving, setSaving] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [tried, setTried] = useState(false)

  const products = useMemo(() => (menu?.categorias ?? []).flatMap((c) => c.productos.map((p) => ({ ...p, categoria: c }))), [menu])
  const current = view?.kind === 'product' ? products.find((p) => p.id === view.id) : null
  const original = useMemo(() => (current ? toDraft(current) : view?.kind === 'new' ? emptyDraft(view.categoriaId) : null), [current, view])
  const dirty = !!draft && !!original && JSON.stringify(draft) !== JSON.stringify(original)

  const load = useCallback(async () => {
    try { const m = await api.adminMenu(); setMenu(m); setError(null); return m } catch (err) { setError(err.message); return null }
  }, [])

  useEffect(() => {
    load().then((m) => {
      const first = m?.categorias.flatMap((c) => c.productos)[0]
      if (first) { setView({ kind: 'product', id: first.id }); setDraft(toDraft(first)) }
    })
  }, [load])

  /** Cambia de vista salvo que haya cambios sin guardar. */
  const go = (next, nextDraft = null) => {
    if (dirty) { setBlocked(true); return }
    setBlocked(false); setTried(false)
    setView(next); setDraft(nextDraft)
  }
  const openProduct = (p) => go({ kind: 'product', id: p.id }, toDraft(p))
  const set = (patch) => { setBlocked(false); setDraft((d) => ({ ...d, ...patch })) }
  const setSize = (key, patch) => set({ variantes: draft.variantes.map((v) => (v.key === key ? { ...v, ...patch } : v)) })
  const addSize = () => set({ variantes: [...draft.variantes, { key: `n${++tmp}`, id: null, nombre: '', precio: null, activa: true }] })
  const removeSize = (v) => set({ variantes: v.id ? draft.variantes.map((x) => (x.key === v.key ? { ...x, activa: false } : x)) : draft.variantes.filter((x) => x.key !== v.key) })
  const discard = () => { setDraft(original); setBlocked(false); setTried(false) }

  const save = async () => {
    setTried(true)
    if (problem(draft)) return
    setSaving(true)
    const d = draft
    const sizes = activeSizes(d)
    const base = d.precioBase ?? Math.min(...sizes.map((v) => v.precio))
    try {
      let pid = current?.id
      if (!pid) {
        const { product } = await api.createProduct({ categoriaId: d.categoriaId, nombre: d.nombre.trim(), descripcion: d.descripcion.trim() || undefined, precioBase: base, sinTacc: d.sinTacc })
        pid = product.id
        if (d.agotado || !d.activo) await api.patchProduct(pid, { agotado: d.agotado, activo: d.activo })
      } else {
        const o = original
        const diff = {}
        if (d.nombre.trim() !== o.nombre) diff.nombre = d.nombre.trim()
        if (d.descripcion.trim() !== o.descripcion) diff.descripcion = d.descripcion.trim() || null
        if (d.categoriaId !== o.categoriaId) diff.categoriaId = d.categoriaId
        if (base !== o.precioBase) diff.precioBase = base
        for (const k of ['sinTacc', 'agotado', 'activo']) if (d[k] !== o[k]) diff[k] = d[k]
        if (Object.keys(diff).length) await api.patchProduct(pid, diff)
      }
      for (const v of d.variantes) {
        if (!v.id) { if (v.activa) await api.createVariant(pid, { nombre: v.nombre.trim(), precio: v.precio }); continue }
        const o = original.variantes.find((x) => x.id === v.id)
        const diff = {}
        if (v.nombre.trim() !== o.nombre) diff.nombre = v.nombre.trim()
        if (v.precio !== o.precio) diff.precio = v.precio
        if (v.activa !== o.activa) diff.activa = v.activa
        if (Object.keys(diff).length) await api.patchVariant(v.id, diff)
      }
      const m = await load()
      const saved = m?.categorias.flatMap((c) => c.productos).find((p) => p.id === pid)
      setView({ kind: 'product', id: pid }); setDraft(saved ? toDraft(saved) : null)
      setTried(false); setBlocked(false)
      onToast({ text: `Guardaste ${d.nombre.trim()}.` })
    } catch (err) {
      onToast({ text: err.message, bad: true })
      await load()
    } finally {
      setSaving(false)
    }
  }

  if (error && !menu) return <div className="adm-empty" role="alert"><p>{error}</p><button type="button" className="big-btn b-ghost" onClick={load}>Reintentar</button></div>
  if (!menu) return <div className="adm-empty" aria-busy="true">Cargando el menú…</div>

  const filtered = q.trim() ? products.filter((p) => norm(p.nombre).includes(norm(q.trim()))) : null
  const catOf = current?.categoria ?? menu.categorias.find((c) => c.id === draft?.categoriaId) ?? menu.categorias[0]

  return (
    <div className="adm-menu">
      <aside className="adm-list" aria-label="Productos">
        <label className="sr" htmlFor="adm-q">Buscar producto</label>
        <input id="adm-q" className="adm-find" type="search" placeholder="Buscar producto" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
        <div className="adm-scroll">
          {(filtered ? [{ id: 'q', nombre: 'Resultados', activa: true, productos: filtered }] : menu.categorias).map((c) => (
            <section key={c.id} className="adm-cat">
              <h3>{c.nombre}{!c.activa && <small> (oculta)</small>}<span>{c.productos.length}</span></h3>
              {c.productos.map((p) => (
                <button key={p.id} type="button" className={`adm-it${p.activo ? '' : ' off'}`} aria-current={view?.kind === 'product' && view.id === p.id ? 'true' : undefined} onClick={() => openProduct(p)}>
                  {p.agotado && <span className="dot" title="Agotado" aria-label="Agotado" />}
                  <span className="nm">{p.nombre}{!p.activo && ', oculto'}</span>
                  <span className="pr">{priceLabel(p)}</span>
                </button>
              ))}
              {!c.productos.length && <p className="adm-none">{filtered ? 'Ningún producto con ese nombre.' : 'Sin productos todavía.'}</p>}
            </section>
          ))}
        </div>
        <div className="adm-list-foot">
          <button type="button" className="adm-new" onClick={() => go({ kind: 'new', categoriaId: catOf?.id }, emptyDraft(catOf?.id))} disabled={!menu.categorias.length}>+ Producto nuevo</button>
          <div className="adm-more">
            <button type="button" aria-pressed={view?.kind === 'categories'} onClick={() => go({ kind: 'categories' })}>Categorías</button>
            <button type="button" aria-pressed={view?.kind === 'extras'} onClick={() => go({ kind: 'extras' })}>Extras</button>
          </div>
        </div>
      </aside>

      {blocked && <p className="adm-blocked" role="alert">Tenés cambios sin guardar en {draft?.nombre || 'el producto nuevo'}. Guardalos o descartalos antes de cambiar.</p>}

      {view?.kind === 'categories' && <CategoriesPanel menu={menu} reload={load} onToast={onToast} />}
      {view?.kind === 'extras' && <ExtrasPanel extras={menu.extras} reload={load} onToast={onToast} />}
      {(view?.kind === 'product' || view?.kind === 'new') && draft && (
        <ProductSheet
          draft={draft} isNew={view.kind === 'new'} categorias={menu.categorias} current={current} products={products}
          set={set} setSize={setSize} addSize={addSize} removeSize={removeSize}
          dirty={dirty} saving={saving} error={tried ? problem(draft) : null}
          onSave={save} onDiscard={discard} onOpen={openProduct}
        />
      )}
      {!view && <div className="adm-empty">Todavía no hay productos. Creá una categoría y después el primer producto.</div>}
    </div>
  )
}

function ProductSheet({ draft, isNew, categorias, current, products, set, setSize, addSize, removeSize, dirty, saving, error, onSave, onDiscard, onOpen }) {
  const siblings = current ? products.filter((p) => p.categoriaId === current.categoriaId) : []
  const at = siblings.findIndex((p) => p.id === current?.id)
  const cat = categorias.find((c) => c.id === draft.categoriaId)
  const sizes = activeSizes(draft)
  return (
    <section className="adm-sheet" aria-label={isNew ? 'Producto nuevo' : `Editar ${current?.nombre}`}>
      <header className="adm-head">
        <div>
          <p className="crumb">{isNew ? `Producto nuevo en ${cat?.nombre ?? ''}` : `${current.categoria.nombre}, producto ${at + 1} de ${siblings.length}`}</p>
          <h1>{draft.nombre.trim() || 'Sin nombre'}</h1>
        </div>
        {!isNew && (
          <div className="adm-nav">
            <button type="button" className="icon" aria-label="Producto anterior" disabled={at <= 0} onClick={() => onOpen(siblings[at - 1])}>‹</button>
            <button type="button" className="icon" aria-label="Producto siguiente" disabled={at >= siblings.length - 1} onClick={() => onOpen(siblings[at + 1])}>›</button>
          </div>
        )}
      </header>

      <div className="adm-form">
        <div className="adm-row2">
          <label className="field">Nombre<input value={draft.nombre} maxLength={60} onChange={(e) => set({ nombre: e.target.value })} /></label>
          <label className="field">Categoría
            <select value={draft.categoriaId} onChange={(e) => set({ categoriaId: e.target.value })}>
              {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}{c.activa ? '' : ' (oculta)'}</option>)}
            </select>
          </label>
        </div>
        <label className="field">Descripción
          <textarea rows={2} maxLength={200} value={draft.descripcion} placeholder="Contá qué lleva: carne, queso, salsa." onChange={(e) => set({ descripcion: e.target.value })} />
        </label>

        <div className="field" role="group" aria-label="Precio">
          <span>{sizes.length ? 'Tamaños y precios' : 'Precio'}</span>
          <div className="adm-ticket">
            {!sizes.length && (
              <div className="r one"><b>Precio único</b><MoneyInput label="Precio único" value={draft.precioBase} onChange={(n) => set({ precioBase: n })} /></div>
            )}
            {sizes.map((v, i) => (
              <div className="r" key={v.key}>
                <input className="size-name" aria-label={`Nombre del tamaño ${i + 1}`} placeholder="Doble" maxLength={60} value={v.nombre} onChange={(e) => setSize(v.key, { nombre: e.target.value })} />
                <MoneyInput label={`Precio de ${v.nombre || `tamaño ${i + 1}`}`} value={v.precio} onChange={(n) => setSize(v.key, { precio: n })} />
                <button type="button" className="x" aria-label={`Quitar ${v.nombre || 'tamaño'}`} onClick={() => removeSize(v)}>✕</button>
              </div>
            ))}
            <button type="button" className="r add" onClick={addSize}>+ Agregar tamaño</button>
          </div>
        </div>

        <div className="toggles">
          <ToggleRow title="Sin TACC" help="Solo si cumple la Ley 26.588." checked={draft.sinTacc} onChange={(v) => set({ sinTacc: v })} />
          <ToggleRow title="Agotado" help="Se ve en gris y no se puede pedir." tone="warn" checked={draft.agotado} onChange={(v) => set({ agotado: v })} />
          <ToggleRow title="En el menú" help="Apagado, desaparece de la web sin perder el historial." checked={draft.activo} onChange={(v) => set({ activo: v })} />
        </div>

        {error && <p className="form-err" role="alert">{error}</p>}
        <div className="adm-save">
          <button type="button" className="big-btn b-ghost" disabled={!dirty || saving} onClick={onDiscard}>Descartar</button>
          <button type="button" className="big-btn b-open" disabled={(!dirty && !isNew) || saving} onClick={onSave}>{saving ? 'Guardando…' : isNew ? 'Crear producto' : 'Guardar cambios'}</button>
        </div>
      </div>

      <Preview draft={draft} />
    </section>
  )
}

/** Cómo lo ve el cliente en la web (misma tarjeta crema sobre los cuadros). */
function Preview({ draft }) {
  const sizes = activeSizes(draft).filter((v) => v.precio != null)
  const from = sizes.length ? Math.min(...sizes.map((v) => v.precio)) : draft.precioBase
  return (
    <div className="adm-preview">
      <span>Así lo ve el cliente</span>
      <div className="phone">
        {draft.activo ? (
          <div className={`pcard${draft.agotado ? ' out' : ''}`}>
            <div className="ln"><b>{draft.nombre.trim() || 'Sin nombre'}</b><i /><span>{from == null ? '' : `${sizes.length > 1 ? 'desde ' : ''}${money(from)}`}</span></div>
            {(draft.sinTacc || draft.agotado) && <div className="tags">{draft.sinTacc && <span>sin TACC</span>}{draft.agotado && <span className="ag">Agotado</span>}</div>}
            {draft.descripcion.trim() && <p>{draft.descripcion.trim()}</p>}
            {sizes.length > 1 && <div className="opts">{sizes.map((v, i) => <span key={v.key} className={i === 0 ? 'on' : ''}>{v.nombre || 'Tamaño'} {money(v.precio)}</span>)}</div>}
          </div>
        ) : <p className="pcard hidden-note">No aparece en la web: está fuera del menú.</p>}
      </div>
      <small>La vista previa cambia mientras editás.</small>
    </div>
  )
}
