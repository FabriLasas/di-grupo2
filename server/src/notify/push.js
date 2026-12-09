import { sendNotification } from 'web-push'

// El servidor le hace un POST a la URL que manda el navegador. Para que nadie pueda usar eso
// para pegarle a otras direcciones (SSRF), solo se aceptan los servicios de push de los navegadores.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge en Android, Samsung Internet
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/, // Safari (Mac e iPhone)
  /\.push\.apple\.com$/,
  /\.notify\.windows\.com$/, // Edge en Windows
]

/** true si el endpoint es https y de un servicio de push conocido. */
export function isPushEndpoint(endpoint) {
  let u
  try { u = new URL(endpoint) } catch { return false }
  return u.protocol === 'https:' && !u.username && !u.password && (u.port === '' || u.port === '443') && PUSH_HOSTS.some((re) => re.test(u.hostname))
}

/**
 * Envío de notificaciones Web Push. null si no hay claves VAPID (no se ofrece el botón).
 * send() lanza un error con statusCode 404/410 cuando la suscripción ya no existe.
 */
export function createPusher(config) {
  if (!config.vapidPublicKey || !config.vapidPrivateKey) return null
  const vapidDetails = { subject: config.vapidSubject, publicKey: config.vapidPublicKey, privateKey: config.vapidPrivateKey }
  return {
    publicKey: config.vapidPublicKey,
    async send(sub, payload) {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { TTL: 60 * 60, urgency: 'high', vapidDetails, timeout: 10_000 },
      )
    },
  }
}
