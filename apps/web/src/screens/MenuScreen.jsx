import { useEffect, useRef, useState } from 'react'
import { formatPrice } from '@fino/shared'
import { useStore, closedMessage } from '../state/store.jsx'

function priceLabel(p) {
  if (!p.variantes.length) return formatPrice(p.precioBase)
  return `desde ${formatPrice(Math.min(...p.variantes.map((v) => v.precio)))}`
}

/**
 * Categoría que se está mirando: la última cuyo título ya llegó a la parte de arriba de la pantalla.
 * Marca su chip y lo desliza a la vista dentro de la tira (sin mover la página).
 */
function useCurrentCategory(categorias) {
  const [current, setCurrent] = useState(null)
  const chipsRef = useRef(null)
  useEffect(() => {
    if (!categorias?.length) return
    let frame = 0
    const check = () => {
      frame = 0
      // cuenta como actual apenas su título entra en el cuarto de arriba de la pantalla
      const line = (chipsRef.current?.getBoundingClientRect().bottom ?? 0) + Math.min(160, window.innerHeight * 0.25)
      let id = categorias[0].id
      for (const c of categorias) {
        const el = document.getElementById(`cat-${c.id}`)
        if (el && el.getBoundingClientRect().top <= line) id = c.id
      }
      // al llegar al final de la página, la última categoría (aunque su título no llegue arriba)
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) id = categorias.at(-1).id
      setCurrent(id)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(check) }
    check()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => { window.removeEventListener('scroll', onScroll); window.removeEventListener('resize', onScroll); if (frame) cancelAnimationFrame(frame) }
  }, [categorias])

  useEffect(() => {
    const strip = chipsRef.current
    const chip = strip?.querySelector('[aria-current="true"]')
    if (!strip || !chip) return
    const left = chip.offsetLeft - (strip.clientWidth - chip.offsetWidth) / 2
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    strip.scrollTo?.({ left: Math.max(0, left), behavior: reduce ? 'auto' : 'smooth' })
  }, [current])

  return { current, chipsRef }
}

/** Menú Tablero: tarjeta crema con chips, líneas punteadas y botón "+". */
export function MenuScreen({ onAdd = () => {} }) {
  const { menu, store, loading, error, reload } = useStore()
  const notice = closedMessage(store)
  const { current, chipsRef } = useCurrentCategory(menu?.categorias)

  if (error && !menu) {
    return (
      <section className="card center" aria-live="polite">
        <p className="lead">No pudimos cargar el menú.</p>
        <button className="btn" onClick={reload}>Reintentar</button>
      </section>
    )
  }
  if (loading && !menu) {
    return (
      <section className="card" aria-busy="true" aria-label="Cargando menú">
        <h1>Menú Fino</h1>
        {[0, 1, 2].map((i) => <div key={i} className="skeleton" />)}
      </section>
    )
  }

  const go = (id) => document.getElementById(`cat-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <>
      {notice && <p className="notice" role="status">{notice}</p>}
      <section className="card">
        <h1>Menú Fino</h1>
        <nav className="chips" aria-label="Categorías" ref={chipsRef}>
          {menu.categorias.map((c) => <button key={c.id} type="button" aria-current={c.id === current ? 'true' : undefined} onClick={() => go(c.id)}>{c.nombre}</button>)}
        </nav>
        {menu.categorias.map((c) => (
          <section key={c.id} id={`cat-${c.id}`} className="cat" aria-labelledby={`h-${c.id}`}>
            <h2 id={`h-${c.id}`}>{c.nombre}</h2>
            {c.productos.map((p) => (
              <article key={p.id} className={`item${p.agotado ? ' off' : ''}`}>
                <div className="row">
                  <b>{p.nombre}</b><span className="dash" aria-hidden="true" /><span className="pr">{priceLabel(p)}</span>
                </div>
                {p.descripcion && <p className="desc">{p.descripcion}</p>}
                {p.agotado
                  ? <span className="sold">Agotado</span>
                  : <button className="add" type="button" aria-label={`Agregar ${p.nombre}`} onClick={(e) => onAdd(p, e.currentTarget)}>+</button>}
              </article>
            ))}
          </section>
        ))}
        <p className="tacc">*Disponible opción pan sin TACC</p>
      </section>
    </>
  )
}
