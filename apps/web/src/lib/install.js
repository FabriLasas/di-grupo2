/**
 * Instalar la web como app. Chrome/Edge en Android avisan con "beforeinstallprompt" (hay que guardarlo
 * apenas llega, antes de que React monte); en iPhone no hay aviso: se instala desde Compartir → "Agregar a inicio".
 */
let deferred = null
let installed = false
const listeners = new Set()
const emit = () => listeners.forEach((fn) => fn())

export function listenForInstall() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; emit() })
  window.addEventListener('appinstalled', () => { deferred = null; installed = true; emit() })
}

/** 'instalada' | 'ofrecer' (Android/escritorio con aviso) | 'ios' (instrucciones) | 'nada' */
export function installState() {
  if (typeof window === 'undefined') return 'nada'
  const standalone = navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches
  if (installed || standalone) return 'instalada'
  if (deferred) return 'ofrecer'
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) return 'ios'
  return 'nada'
}

export function onInstallChange(fn) { listeners.add(fn); return () => listeners.delete(fn) }

/** Abre el diálogo del navegador. Devuelve true si la persona aceptó. */
export async function promptInstall() {
  if (!deferred) return false
  const e = deferred
  deferred = null
  await e.prompt()
  const { outcome } = await e.userChoice
  emit()
  return outcome === 'accepted'
}
