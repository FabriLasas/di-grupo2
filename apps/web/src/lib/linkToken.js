/**
 * Token de un link de email (?token=...). Lo saca de la barra de direcciones apenas lo lee,
 * así no queda en el historial ni viaja si la persona copia la URL.
 */
export function readLinkToken(location) {
  const token = new URLSearchParams(location.search).get('token')
  if (token && typeof window !== 'undefined' && window.location.search.includes('token=')) {
    try { window.history.replaceState(window.history.state, '', window.location.pathname) } catch { /* sin history */ }
  }
  return token
}

const calls = new Map()
/**
 * Corre fn(token) una sola vez por token (los links son de un solo uso y StrictMode monta dos veces).
 * @template T
 * @param {string} token
 * @param {(token: string) => Promise<T>} fn
 * @returns {Promise<T>}
 */
export function oncePerToken(token, fn) {
  if (!calls.has(token)) calls.set(token, fn(token))
  return calls.get(token)
}
