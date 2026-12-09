import * as api from '../api/endpoints.js'

/** El navegador puede recibir avisos. */
export function pushSupported() {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}

/** iPhone/iPad sin instalar la web: Safari solo da avisos si se abre desde la pantalla de inicio. */
export function iosNeedsInstall() {
  if (typeof navigator === 'undefined') return false
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const standalone = navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches
  return ios && !standalone
}

function keyBytes(base64url) {
  const pad = '='.repeat((4 - (base64url.length % 4)) % 4)
  const raw = atob((base64url + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration('/')) ?? navigator.serviceWorker.ready
}

/** Suscripción de este navegador, si existe. */
export async function currentSubscription() {
  if (!pushSupported()) return null
  const reg = await registration()
  return reg?.pushManager.getSubscription() ?? null
}

/**
 * Pide permiso y suscribe este navegador a los avisos de la cuenta.
 * @returns {Promise<'on'|'denied'|'default'>}
 */
export async function enablePush(publicKey) {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission
  const reg = await registration()
  const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  const { endpoint, keys } = sub.toJSON()
  await api.pushSubscribe({ endpoint, keys })
  return 'on'
}

/** Da de baja este navegador (al cerrar sesión), así un celular compartido no recibe avisos de otra cuenta. */
export async function disablePushHere({ tellServer = true } = {}) {
  try {
    const sub = await currentSubscription()
    if (!sub) return
    if (tellServer) await api.pushUnsubscribe(sub.endpoint).catch(() => {})
    await sub.unsubscribe()
  } catch { /* sin soporte o sin service worker: nada que dar de baja */ }
}
